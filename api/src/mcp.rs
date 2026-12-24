//! The library as MCP tools, for Claude and other agents. The tools answer from
//! the same handlers as the HTTP API, and all else that they read goes through
//! `open_blocks`, so nothing private or withheld can be served.

use std::{
    collections::{BTreeMap, HashMap},
    sync::{Arc, LazyLock},
};

use axum::{
    Json,
    extract::{Path, Query, State},
};
use base64::{Engine, prelude::BASE64_STANDARD};
use rmcp::{
    ErrorData, RoleServer, ServerHandler,
    handler::server::{router::tool::ToolRouter, wrapper::Parameters},
    model::{
        CallToolResult, ContentBlock, Implementation, ListResourcesResult, PaginatedRequestParams,
        ReadResourceRequestParams, ReadResourceResponse, ReadResourceResult, ServerCapabilities,
        ServerConfig,
    },
    schemars,
    service::RequestContext,
    tool, tool_handler, tool_router,
    transport::streamable_http_server::{
        StreamableHttpServerConfig, StreamableHttpService, session::never::NeverSessionManager,
    },
};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use sqlx::FromRow;

use crate::{
    AppState,
    error::ApiError,
    identifiers,
    read::{self, Block},
    search::{self, SearchQuery},
    views,
};

const INSTRUCTIONS: &str = "\
Foldout is a library of industrial maintenance manuals, split into blocks: sections, paragraphs, \
tables, notices, figures and parts-list rows.

Start with search, or with resolve_part for a whole part or stock number. Snippets are cut short, \
so read around a result with get_section before you rely on it. See a drawing with get_figure. \
When the user should see something for themselves, use a show tool.

Cite the manual, revision and page for every fact, and link to url_of_block with the block's id \
in place of {id}: it opens the printed page at that passage. Pages are PDF pages.

Give the notices (dangers, warnings and cautions) that apply to a procedure before its steps. \
Software parsed the text, so have the reader check torques, part numbers and other critical \
values on the page. Copyrighted material is left out, so a table or figure that the text mentions \
may be missing.";

/// About 5,000 tokens of blocks as JSON, which is what the reader pays for.
const MAX_SECTION_CHARS: usize = 20_000;

/// When a section is too long to give whole, it starts up to this many blocks
/// and characters before the one asked for.
const LEAD_IN_BLOCKS: usize = 3;
const LEAD_IN_CHARS: usize = 2_000;

/// Facts that repeat the text or only matter for drawing a page.
const UNUSED_FACTS: [&str; 16] = [
    "columns",
    "complete",
    "emphasis",
    "folio",
    "frequency",
    "image",
    "implied",
    "index",
    "labels",
    "level",
    "marker",
    "number",
    "part_number_normalized",
    "targets",
    "term",
    "view_box",
];

pub type Service = StreamableHttpService<Tools, NeverSessionManager>;

/// Every request stands alone, so any number of API instances can answer.
pub fn service(state: AppState) -> Service {
    let config = StreamableHttpServerConfig::default()
        .with_legacy_session_mode(false)
        .with_json_response(true)
        // The host check protects private servers from hostile web pages. This
        // one is public and read-only.
        .disable_allowed_hosts();
    StreamableHttpService::new(
        move || {
            Ok(Tools {
                state: state.clone(),
            })
        },
        Default::default(),
        config,
    )
}

/// The tools, with input schemas cut down to what a model needs: every client
/// puts them in the context of every chat.
static ROUTER: LazyLock<ToolRouter<Tools>> = LazyLock::new(|| {
    let mut router = Tools::tool_router() + Tools::views_router();
    for route in router.map.values_mut() {
        slim(Arc::make_mut(&mut route.attr.input_schema));
    }
    router
});

/// Drops the schema's dialect, the sizes of integers, and null as a type:
/// what is not in `required` can be left out anyway.
fn slim(schema: &mut Map<String, Value>) {
    schema.remove("$schema");
    let properties = schema.get_mut("properties").and_then(Value::as_object_mut);
    for property in properties.into_iter().flat_map(Map::values_mut) {
        if let Some(property) = property.as_object_mut() {
            property.remove("format");
            if let Some(kinds) = property.get_mut("type").and_then(Value::as_array_mut) {
                kinds.retain(|kind| kind != "null");
                if let [kind] = kinds.as_slice() {
                    let kind = kind.clone();
                    property.insert("type".into(), kind);
                }
            }
        }
    }
}

#[derive(Clone)]
pub struct Tools {
    pub(crate) state: AppState,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct SearchArgs {
    /// Words or a number. A "quoted phrase" must appear and a -word must not.
    query: String,
    /// Search only this manual.
    manual_id: Option<String>,
    /// Up to 25. Default 10.
    limit: Option<i64>,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct SectionArgs {
    /// Any block's id.
    id: String,
    /// To read on, next_offset from the last call.
    offset: Option<usize>,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct FigureArgs {
    manual_id: String,
    /// The printed number, such as 5 or 2-11.
    figure: String,
    /// Default 1.
    sheet: Option<i32>,
    /// False leaves out the drawing. Default true.
    include_image: Option<bool>,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct PartArgs {
    /// With or without dashes.
    number: String,
}

#[tool_router]
impl Tools {
    #[tool(
        description = "List the manuals, with the equipment that each one covers.",
        annotations(title = "List manuals", read_only_hint = true, open_world_hint = false)
    )]
    async fn list_manuals(&self) -> Result<CallToolResult, ErrorData> {
        reply(self.manuals().await)
    }

    #[tool(
        description = "Search every manual, or one, for words, part or stock numbers, and paragraph, table or figure numbers. Exact numbers come first. Each result has a snippet, and the section it is in with the approximate tokens to read it all.",
        annotations(
            title = "Search manuals",
            read_only_hint = true,
            open_world_hint = false
        )
    )]
    async fn search(
        &self,
        Parameters(args): Parameters<SearchArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        reply(self.find(args).await)
    }

    #[tool(
        description = "Read the section, table or parts list that a block is in, and the notices that apply to it. A long one comes in parts, starting just before the block.",
        annotations(
            title = "Read a section",
            read_only_hint = true,
            open_world_hint = false
        )
    )]
    async fn get_section(
        &self,
        Parameters(args): Parameters<SectionArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        reply(self.section(args).await)
    }

    #[tool(
        description = "See one sheet of a figure: the drawing, and the parts that its callouts point to.",
        annotations(title = "See a figure", read_only_hint = true, open_world_hint = false)
    )]
    async fn get_figure(
        &self,
        Parameters(args): Parameters<FigureArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        match self.figure(args).await {
            Ok((figure, image)) => {
                let mut content = vec![text(&figure)];
                content.extend(image);
                Ok(CallToolResult::success(content))
            }
            Err(error) => reply(Err(error)),
        }
    }

    #[tool(
        description = "Find every parts-list row for a whole part number or national stock number, and the figure sheets that show it. Use search for part of a number.",
        annotations(
            title = "Look up a part",
            read_only_hint = true,
            open_world_hint = false
        )
    )]
    async fn resolve_part(
        &self,
        Parameters(args): Parameters<PartArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        reply(self.part(args).await)
    }
}

#[tool_handler(router = ROUTER)]
impl ServerHandler for Tools {
    fn get_info(&self) -> ServerConfig {
        let capabilities = ServerCapabilities::builder()
            .enable_tools()
            .enable_resources()
            .build();
        ServerConfig::new(capabilities)
            .with_server_info(
                Implementation::new("foldout", env!("CARGO_PKG_VERSION")).with_title("Foldout"),
            )
            .with_instructions(INSTRUCTIONS)
    }

    async fn list_resources(
        &self,
        _: Option<PaginatedRequestParams>,
        _: RequestContext<RoleServer>,
    ) -> Result<ListResourcesResult, ErrorData> {
        Ok(ListResourcesResult::with_all_items(views::resources()))
    }

    async fn read_resource(
        &self,
        request: ReadResourceRequestParams,
        _: RequestContext<RoleServer>,
    ) -> Result<ReadResourceResponse, ErrorData> {
        let view = self
            .view(&request.uri)
            .ok_or_else(|| ErrorData::resource_not_found("no such resource", None))?;
        Ok(ReadResourceResult::new(vec![view]).into())
    }
}

/// What the caller can put right is a tool result, so that the model reads it.
pub(crate) fn reply(result: Result<Value, ApiError>) -> Result<CallToolResult, ErrorData> {
    match result {
        Ok(value) => Ok(CallToolResult::success(vec![text(&value)])),
        Err(ApiError::NotFound) => Ok(CallToolResult::error(vec![ContentBlock::text(
            "Not found. Use an id from another result. Copyrighted material is also left out.",
        )])),
        Err(ApiError::Invalid(reason)) => {
            Ok(CallToolResult::error(vec![ContentBlock::text(reason)]))
        }
        Err(error) => {
            tracing::error!(?error, "MCP tool failed");
            Err(ErrorData::internal_error("internal error", None))
        }
    }
}

fn text(value: &Value) -> ContentBlock {
    ContentBlock::text(value.to_string())
}

/// The smallest section, table, parts list or figure around a block.
#[derive(FromRow)]
pub(crate) struct Enclosing {
    block_id: String,
    pub(crate) id: String,
    pub(crate) r#type: String,
    pub(crate) annotation: Value,
    pub(crate) content: Option<Value>,
    chars: i64,
    blocks: i64,
}

#[derive(FromRow)]
struct Member {
    id: String,
    annotation: Value,
    content: Option<Value>,
    /// The tables, figures and paragraphs that the text names.
    refs: Option<Value>,
}

impl Tools {
    async fn manuals(&self) -> Result<Value, ApiError> {
        let Json(manuals) = read::list_manuals(State(self.state.clone())).await?;
        Ok(json!({
            "manuals": manuals.iter().map(|m| {
                let mut out = manual_summary(&m.document);
                out["full_title"] = m.document["title"].clone();
                for name in ["publisher", "identifiers", "equipment"] {
                    if let Some(value) = m.document.get(name) {
                        out[name] = value.clone();
                    }
                }
                out["pages"] = m.document["source"]["page_count"].clone();
                out
            }).collect::<Vec<_>>(),
        }))
    }

    async fn find(&self, args: SearchArgs) -> Result<Value, ApiError> {
        if args.query.trim().is_empty() {
            return Err(ApiError::Invalid("The query is empty.".into()));
        }
        if let Some(manual) = &args.manual_id {
            self.check_manual(manual).await?;
        }
        let query = SearchQuery {
            q: args.query,
            manual: args.manual_id,
            limit: Some(args.limit.unwrap_or(10).clamp(1, 25)),
        };
        let Json(hits) = search::search(State(self.state.clone()), Query(query)).await?;

        let ids: Vec<String> = hits.iter().map(|h| block_id(&h.annotation)).collect();
        let (sections, sheets) = tokio::try_join!(self.enclosing(&ids), self.sheets_showing(&ids))?;
        let results: Vec<Value> = hits
            .iter()
            .zip(&ids)
            .map(|(hit, id)| {
                let mut out = block(&hit.annotation, Some(&hit.content));
                out.insert("manual".into(), hit.annotation["document_id"].clone());
                if hit.annotation["type"] == "part_row" {
                    out.remove("smr");
                } else {
                    // The snippet stands in for the text, which can be long.
                    for name in ["text", "cells", "columns"] {
                        out.remove(name);
                    }
                    let snippet: String = hit.snippet.iter().map(|s| s.text.as_str()).collect();
                    out.insert("snippet".into(), json!(snippet));
                }
                if hit.matched != "text" {
                    out.insert("matched".into(), json!(hit.matched));
                }
                if let Some(sheets) = sheets.get(id) {
                    out.insert("shown_on_sheets".into(), json!(sheets));
                }
                if let Some(section) = sections.get(id) {
                    out.insert("section".into(), section_summary(section, id));
                }
                out.into()
            })
            .collect();
        let manuals = hits.iter().map(|h| (&*h.manual_title, &h.annotation));
        let mut out = self.sources(manuals);
        out.insert("results".into(), json!(results));
        if results.is_empty() {
            out.insert(
                "note".into(),
                json!("Nothing matched. Try fewer words, or other ones."),
            );
        }
        Ok(out.into())
    }

    async fn section(&self, args: SectionArgs) -> Result<Value, ApiError> {
        let around = self
            .enclosing(std::slice::from_ref(&args.id))
            .await?
            .remove(&args.id)
            .ok_or(ApiError::NotFound)?;
        let members: Vec<Member> = sqlx::query_as(
            "WITH RECURSIVE down AS (
                 SELECT id FROM open_blocks WHERE id = $1
                 UNION ALL
                 SELECT b.id FROM down JOIN open_blocks b ON b.parent_id = down.id
             )
             SELECT b.id, b.annotation, b.content,
                    (SELECT jsonb_agg(jsonb_build_object('ref', l.ref, 'id', l.target) ORDER BY l.ord)
                     FROM block_links l JOIN open_blocks t ON t.id = l.target
                     WHERE l.block_id = b.id AND l.type = 'reference') AS refs
             FROM down JOIN open_blocks b ON b.id = down.id
             WHERE b.type <> 'callout' ORDER BY b.seq",
        )
        .bind(&around.id)
        .fetch_all(&self.state.pool)
        .await?;

        // A table gives its column headings once, not again as a row.
        let columns: HashMap<String, Value> = members
            .iter()
            .filter(|m| m.annotation["type"] == "table")
            .map(|m| (m.id.clone(), m.annotation["data"]["columns"].clone()))
            .collect();
        let members: Vec<(String, Map<String, Value>)> = members
            .into_iter()
            .filter(|m| {
                let table = m.annotation["parent_id"].as_str();
                let columns = table.and_then(|id| columns.get(id));
                m.annotation["data"]["kind"] != "header"
                    || m.content.as_ref().map(|c| &c["fields"]["cells"]) != columns
            })
            .map(|m| {
                let mut block = block(&m.annotation, m.content.as_ref());
                if around.r#type == "parts_list" {
                    block.remove("figure");
                }
                if let Some(refs) = m.refs {
                    block.insert("references".into(), refs);
                }
                (m.id, block)
            })
            .collect();

        let sizes: Vec<usize> = members
            .iter()
            .map(|(_, block)| json!(block).to_string().len())
            .collect();
        let asked_for = members
            .iter()
            .position(|(id, _)| *id == args.id)
            .unwrap_or(0);
        let window = window(&sizes, asked_for, args.offset);
        let shown = &members[window.clone()];
        let (first, _) = shown.first().ok_or_else(|| {
            ApiError::Invalid(format!("The section has only {} blocks.", members.len()))
        })?;

        // The notices that apply to the first block shown are all those that
        // apply to any block shown and are not themselves shown.
        let Json(context) = read::get_block(State(self.state.clone()), Path(first.clone())).await?;
        let manual = self.manual_of(&around.annotation).await?;

        let mut out = json!({
            "manual": manual,
            "url_of_block": self.url("{id}"),
            "section": block(&around.annotation, around.content.as_ref()),
            "within": context.ancestors.iter()
                .take_while(|a| block_id(&a.annotation) != around.id)
                .map(|a| title(&a.annotation, a.content.as_ref()))
                .collect::<Vec<_>>(),
            "notices": context.notices.iter()
                .map(|n| block(&n.annotation, n.content.as_ref()))
                .collect::<Vec<_>>(),
            "blocks": shown.iter()
                .filter(|(id, _)| *id != around.id)
                .map(|(_, block)| block)
                .collect::<Vec<_>>(),
            "offset": window.start,
            "total_blocks": members.len(),
        });
        if window.end < members.len() {
            out["next_offset"] = json!(window.end);
        }
        Ok(out)
    }

    async fn figure(&self, args: FigureArgs) -> Result<(Value, Option<ContentBlock>), ApiError> {
        let number = args
            .figure
            .trim_start_matches(|c: char| !c.is_ascii_digit())
            .trim_end();
        let sheet = args.sheet.unwrap_or(1);
        let path = Path((args.manual_id.clone(), number.to_owned(), sheet));
        let found = match read::get_figure_sheet(State(self.state.clone()), path).await {
            Ok(Json(found)) => found,
            Err(ApiError::NotFound) => {
                self.check_manual(&args.manual_id).await?;
                return Err(self.missing_sheet(&args.manual_id, number, sheet).await?);
            }
            Err(error) => return Err(error),
        };
        let sheet = &found.sheet.annotation;

        // The labels that point to each row. One that is printed at several
        // places on the sheet is listed once.
        let mut labels: HashMap<&str, Vec<&str>> = HashMap::new();
        let mut unlinked: Vec<&str> = Vec::new();
        for callout in &found.callouts {
            let label = printed(callout.content.as_ref());
            let mut linked = false;
            for row in &found.part_rows {
                let Some(id) = row.annotation["block_id"].as_str() else {
                    continue;
                };
                if link_targets(&callout.annotation).any(|target| target == id) {
                    linked = true;
                    let labels = labels.entry(id).or_default();
                    if !labels.contains(&label) {
                        labels.push(label);
                    }
                }
            }
            if !linked && !unlinked.contains(&label) {
                unlinked.push(label);
            }
        }
        let parts: Vec<_> = found
            .part_rows
            .iter()
            .filter_map(|r| {
                let labels = labels.get(r.annotation["block_id"].as_str()?)?;
                let mut part = block(&r.annotation, r.content.as_ref());
                part.remove("figure");
                part.insert("callouts".into(), json!(labels));
                Some(part)
            })
            .collect();

        let mut out = json!({
            "manual": self.manual_of(sheet).await?,
            "url_of_block": self.url("{id}"),
            "sheet": block(sheet, found.sheet.content.as_ref()),
            "parts": parts,
        });
        if !unlinked.is_empty() {
            out["callouts_without_a_part"] = json!(unlinked);
        }
        if let Some(row) = found.part_rows.first() {
            out["parts_list"] =
                json!({ "id": row.annotation["parent_id"], "rows": found.part_rows.len() });
        }
        let image = match args.include_image {
            Some(false) => None,
            _ => self.picture(&found.sheet).await?,
        };
        Ok((out, image))
    }

    async fn part(&self, args: PartArgs) -> Result<Value, ApiError> {
        if identifiers::normalize(&args.number).is_empty() {
            return Err(ApiError::Invalid("The number is empty.".into()));
        }
        let Json(rows) =
            search::resolve_part(State(self.state.clone()), Path(args.number.clone())).await?;
        if rows.is_empty() {
            return Err(ApiError::Invalid(format!(
                "No parts list has {}. Search also finds part of a number, a description, or a number elsewhere in a manual.",
                args.number
            )));
        }
        let ids: Vec<String> = rows.iter().map(|r| block_id(&r.annotation)).collect();
        let sheets = self.sheets_showing(&ids).await?;
        let manuals = rows.iter().map(|r| (&*r.manual_title, &r.annotation));
        let mut out = self.sources(manuals);
        let rows: Vec<_> = rows
            .iter()
            .zip(&ids)
            .map(|(row, id)| {
                let mut out = block(&row.annotation, Some(&row.content));
                out.insert("manual".into(), row.annotation["document_id"].clone());
                if let Some(sheets) = sheets.get(id) {
                    out.insert("shown_on_sheets".into(), json!(sheets));
                }
                out
            })
            .collect();
        out.insert("rows".into(), json!(rows));
        Ok(out.into())
    }

    pub(crate) async fn enclosing(
        &self,
        ids: &[String],
    ) -> Result<HashMap<String, Enclosing>, sqlx::Error> {
        let found: Vec<Enclosing> = sqlx::query_as(
            "WITH RECURSIVE up AS (
                 SELECT id AS block_id, id, parent_id, type, 0 AS depth
                 FROM open_blocks WHERE id = ANY ($1)
                 UNION ALL
                 SELECT up.block_id, b.id, b.parent_id, b.type, up.depth + 1
                 FROM up JOIN open_blocks b ON b.id = up.parent_id
             ), nearest AS (
                 SELECT DISTINCT ON (block_id) block_id, id FROM up
                 ORDER BY block_id, type IN ('section', 'table', 'parts_list', 'figure', 'index') DESC, depth
             ), down AS (
                 SELECT DISTINCT id AS top, id FROM nearest
                 UNION ALL
                 SELECT down.top, b.id FROM down JOIN open_blocks b ON b.parent_id = down.id
             ), sizes AS (
                 SELECT down.top, sum(length(b.search_text)) AS chars, count(*) AS blocks
                 FROM down JOIN open_blocks b ON b.id = down.id
                 WHERE b.type <> 'callout' GROUP BY down.top
             )
             SELECT n.block_id, b.id, b.type, b.annotation, b.content,
                    coalesce(s.chars, 0)::bigint AS chars, s.blocks
             FROM nearest n JOIN open_blocks b ON b.id = n.id JOIN sizes s ON s.top = n.id",
        )
        .bind(ids)
        .fetch_all(&self.state.pool)
        .await?;
        Ok(found.into_iter().map(|e| (e.block_id.clone(), e)).collect())
    }

    /// For each parts-list row, the sheets of its figure with a callout to it.
    async fn sheets_showing(
        &self,
        ids: &[String],
    ) -> Result<HashMap<String, Vec<i32>>, sqlx::Error> {
        let found: Vec<(String, Vec<i32>)> = sqlx::query_as(
            "SELECT l.target, array_agg(DISTINCT (s.annotation #>> '{data,sheet}')::int)
             FROM block_links l
             JOIN open_blocks c ON c.id = l.block_id AND c.type = 'callout'
             JOIN open_blocks s ON s.id = c.parent_id AND s.type = 'figure_sheet'
             WHERE l.target = ANY ($1) GROUP BY l.target",
        )
        .bind(ids)
        .fetch_all(&self.state.pool)
        .await?;
        Ok(found.into_iter().collect())
    }

    /// The sheet as a picture. Models cannot read SVG, so a vector drawing comes
    /// as the image of its page, which it fills.
    async fn picture(&self, sheet: &Block) -> Result<Option<ContentBlock>, ApiError> {
        let Some(image) = sheet.annotation["data"]["image"].as_str() else {
            return Ok(None);
        };
        let found: Option<(String, String)> = sqlx::query_as(
            "SELECT a.content_type, a.object_key
             FROM manuals m JOIN assets a ON a.manual_id = m.id
             WHERE m.id = $1 AND m.visibility = 'public' AND a.object_key IS NOT NULL
               AND a.content_type IN ('image/png', 'image/jpeg', 'image/webp')
               AND (a.path = $2 OR a.path = (
                   SELECT p ->> 'image' FROM jsonb_array_elements(m.document -> 'pages') p
                   WHERE p -> 'page' = $3 AND p -> 'public' = 'true'))
             ORDER BY a.path = $2 DESC LIMIT 1",
        )
        .bind(sheet.annotation["document_id"].as_str())
        .bind(image)
        .bind(&sheet.annotation["anchor"]["page"])
        .fetch_optional(&self.state.pool)
        .await?;
        let Some((kind, key)) = found else {
            return Ok(None);
        };
        let bytes = self.state.files.get(&key).await?;
        let image = BASE64_STANDARD.encode(bytes);
        Ok(Some(ContentBlock::image(image, kind)))
    }

    pub(crate) async fn manual_of(&self, annotation: &Value) -> Result<Value, ApiError> {
        let id = annotation["document_id"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        let Json(manual) = read::get_manual(State(self.state.clone()), Path(id)).await?;
        Ok(manual_summary(&manual.document))
    }

    /// What is needed to cite blocks from several manuals: each manual once, by
    /// its id, and where to link to.
    fn sources<'a>(
        &self,
        blocks: impl Iterator<Item = (&'a str, &'a Value)>,
    ) -> Map<String, Value> {
        let manuals: BTreeMap<&str, Value> = blocks
            .filter_map(|(title, annotation)| {
                let manual = json!({ "title": title, "revision": annotation["revision"] });
                Some((annotation["document_id"].as_str()?, manual))
            })
            .collect();
        let mut out = Map::new();
        if !manuals.is_empty() {
            out.insert("manuals".into(), json!(manuals));
            if let Some(url) = self.url("{id}") {
                out.insert("url_of_block".into(), json!(url));
            }
        }
        out
    }

    async fn check_manual(&self, id: &str) -> Result<(), ApiError> {
        match read::get_manual(State(self.state.clone()), Path(id.to_owned())).await {
            Err(ApiError::NotFound) => Err(ApiError::Invalid(format!(
                "There is no manual {id}. list_manuals gives the ids."
            ))),
            found => found.map(|_| ()),
        }
    }

    /// Why a figure sheet was not found.
    async fn missing_sheet(
        &self,
        manual_id: &str,
        figure: &str,
        sheet: i32,
    ) -> Result<ApiError, ApiError> {
        let sheets: Option<Option<i32>> = sqlx::query_scalar(
            "SELECT (annotation #>> '{data,sheets}')::int FROM open_blocks
             WHERE manual_id = $1 AND key = $2",
        )
        .bind(manual_id)
        .bind(format!("fig-{figure}"))
        .fetch_optional(&self.state.pool)
        .await?;
        Ok(ApiError::Invalid(match sheets.flatten() {
            Some(sheets) if !(1..=sheets).contains(&sheet) => {
                format!("Figure {figure} has sheets 1 to {sheets}.")
            }
            _ => format!(
                "Figure {figure} is not in this manual, or is left out as copyrighted. Search finds figures by title."
            ),
        }))
    }

    /// The page on the website that shows a block where it is printed.
    pub(crate) fn url(&self, id: &str) -> Option<String> {
        let site = self.state.web_url.as_ref()?;
        Some(format!("{site}/blocks/{id}"))
    }
}

/// A block's words, facts and place in the source.
fn block(annotation: &Value, content: Option<&Value>) -> Map<String, Value> {
    let mut out = Map::new();
    out.insert("id".into(), annotation["block_id"].clone());
    out.insert("type".into(), annotation["type"].clone());
    out.insert("page".into(), annotation["anchor"]["page"].clone());
    if let Some(more) = annotation["continued"].as_array() {
        let pages: Vec<&Value> = more.iter().map(|place| &place["page"]).collect();
        out.insert("continued_on_pages".into(), json!(pages));
    }
    let text = printed(content);
    if let Some(facts) = annotation["data"].as_object() {
        let useful = facts.iter().filter(|(name, value)| match name.as_str() {
            // These go without saying.
            "indent" => **value != 0,
            "kind" => **value != "row",
            "title" => !value.as_str().is_some_and(|title| text.contains(title)),
            name => {
                !UNUSED_FACTS.contains(&name)
                    && !value.is_null()
                    && value.as_array().is_none_or(|a| !a.is_empty())
            }
        });
        out.extend(useful.map(|(name, value)| (name.clone(), value.clone())));
    }
    // A table's column headings are needed to read its rows.
    if annotation["type"] == "table" {
        out.insert("columns".into(), annotation["data"]["columns"].clone());
    }

    let fields = content.map(|c| &c["fields"]).unwrap_or(&Value::Null);
    match annotation["type"].as_str() {
        Some("table_row") if fields["cells"].is_array() => {
            out.insert("cells".into(), fields["cells"].clone());
        }
        // The rest of a parts-list row's text is in its facts.
        Some("part_row") if fields["description"].is_string() => {
            out.insert("text".into(), fields["description"].clone());
            if fields["notes"].as_array().is_some_and(|n| !n.is_empty()) {
                out.insert("notes".into(), fields["notes"].clone());
            }
        }
        _ if !text.is_empty() => {
            out.insert("text".into(), json!(text));
        }
        _ => {}
    }

    out
}

fn manual_summary(document: &Value) -> Value {
    json!({
        "id": document["document_id"],
        "title": document.get("short_title").unwrap_or(&document["title"]),
        "revision": document["revision"],
    })
}

/// The section around a block. One that is the block itself is already named.
fn section_summary(section: &Enclosing, block_id: &str) -> Value {
    let mut out = Map::new();
    out.insert("id".into(), json!(section.id));
    if section.id != block_id {
        out.insert("type".into(), json!(section.r#type));
        out.insert(
            "title".into(),
            json!(title(&section.annotation, section.content.as_ref())),
        );
    }
    // Ids and facts add about 100 characters to each block's text, and a token
    // is about 4 characters.
    let tokens = (section.chars + 100 * section.blocks) / 4;
    out.insert("approx_tokens".into(), json!(tokens));
    out.into()
}

/// The heading as printed, or the parser's name for a part without one.
fn title(annotation: &Value, content: Option<&Value>) -> String {
    let heading = match printed(content) {
        "" => annotation["data"]["title"].as_str().unwrap_or_default(),
        heading => heading,
    };
    // Some headings are printed on several lines, over a rule of underscores.
    let words = heading.split_whitespace();
    words
        .filter(|word| !word.trim_matches('_').is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

pub(crate) fn printed(content: Option<&Value>) -> &str {
    content.and_then(|c| c["text"].as_str()).unwrap_or_default()
}

pub(crate) fn block_id(annotation: &Value) -> String {
    annotation["block_id"]
        .as_str()
        .unwrap_or_default()
        .to_owned()
}

pub(crate) fn link_targets(annotation: &Value) -> impl Iterator<Item = &str> {
    annotation["links"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|link| link["target"].as_str())
}

/// Which blocks to show: from `offset`, or else from the top if everything fits
/// and from just before the block asked for if not. At least one is shown.
fn window(sizes: &[usize], asked_for: usize, offset: Option<usize>) -> std::ops::Range<usize> {
    let fits = sizes.iter().sum::<usize>() <= MAX_SECTION_CHARS;
    let lead_in = || {
        let mut used = 0;
        let before = sizes[..asked_for].iter().rev().take(LEAD_IN_BLOCKS);
        before
            .take_while(|&&size| {
                used += size;
                used <= LEAD_IN_CHARS
            })
            .count()
    };
    let start = match offset {
        Some(offset) => offset.min(sizes.len()),
        None if fits => 0,
        None => asked_for - lead_in(),
    };
    let mut used = 0;
    let shown = sizes[start..]
        .iter()
        .take_while(|&&size| {
            let first = used == 0;
            used += size;
            first || used <= MAX_SECTION_CHARS
        })
        .count();
    start..start + shown
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shows_a_short_section_whole_and_a_long_one_in_parts() {
        assert_eq!(window(&[10, 10, 10], 2, None), 0..3);
        assert_eq!(window(&[10, 10, 10], 2, Some(1)), 1..3);
        assert_eq!(window(&[10], 0, Some(5)), 1..1);

        let long = [9_000; 10];
        assert_eq!(window(&long, 0, None), 0..2);
        assert_eq!(window(&long, 6, None), 6..8);
        assert_eq!(window(&[1_000; 30], 6, None), 4..24);
        assert_eq!(window(&long, 0, Some(9)), 9..10);
        assert_eq!(window(&[50_000, 10], 0, None), 0..1);
    }
}
