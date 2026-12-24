//! The library as MCP tools, for Claude and other agents. The tools answer from
//! the same handlers as the HTTP API, and all else that they read goes through
//! `open_blocks`, so nothing private or withheld can be served.

use std::collections::{HashMap, HashSet};

use axum::{
    Json,
    extract::{Path, Query, State},
};
use base64::{Engine, prelude::BASE64_STANDARD};
use rmcp::{
    ErrorData, ServerHandler,
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock, Implementation, ServerCapabilities, ServerConfig},
    schemars, tool, tool_handler, tool_router,
    transport::streamable_http_server::{
        StreamableHttpServerConfig, StreamableHttpService, session::never::NeverSessionManager,
    },
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use sqlx::FromRow;

use crate::{
    AppState,
    error::ApiError,
    read::{self, Block},
    search::{self, SearchQuery},
};

const INSTRUCTIONS: &str = "\
Foldout holds industrial maintenance manuals, split into blocks: sections, paragraphs, tables, \
warnings, figures and parts-list rows. Start with search, or with resolve_part when you have a \
part number or national stock number. Then read around a result with get_section, and see a \
drawing with get_figure.

Cite the manual, its revision and the page for every fact you take from it, with a link \
that opens the printed page at that passage: the result's url, or url_of_block with the block's id \
in it. Pages are PDF pages, and a bbox \
is left, top, right, bottom in PDF points from the top left of the page. The text was parsed by \
software, so have the reader check torque values, part numbers and other critical details against \
the page.

Always pass on the notices (dangers, warnings and cautions) that come with a procedure, before \
its steps. Material under someone else's copyright is left out, so a table or figure that the \
text mentions may be missing here.";

/// About 3,000 tokens of the manual's text, before ids and positions.
const MAX_SECTION_CHARS: usize = 12_000;

/// When a section is too long to give whole, it starts up to this many blocks
/// and characters before the one asked for.
const LEAD_IN_BLOCKS: usize = 3;
const LEAD_IN_CHARS: usize = 2_000;

/// Facts that repeat the text or only matter for drawing a page.
const UNUSED_FACTS: [&str; 11] = [
    "columns",
    "emphasis",
    "image",
    "implied",
    "labels",
    "level",
    "marker",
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

#[derive(Clone)]
pub struct Tools {
    state: AppState,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct SearchArgs {
    /// Words to look for, or a part number, stock number, paragraph number or code.
    query: String,
    /// Search only this manual, by its id from list_manuals or an earlier result.
    manual_id: Option<String>,
    /// How many results to return, up to 25. The default is 10.
    limit: Option<i64>,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct SectionArgs {
    /// The id of any block, such as a search result or its section.
    id: String,
    /// Where to start, as a number of blocks from the top of the section. Use next_offset from
    /// the last call to read on.
    offset: Option<usize>,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct FigureArgs {
    /// The manual's id.
    manual_id: String,
    /// The figure's number as printed, such as "5" or "2-11".
    figure: String,
    /// The sheet of a figure that has several. The default is 1.
    sheet: Option<i32>,
    /// Whether to return the drawing itself. The default is true.
    include_image: Option<bool>,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct PartArgs {
    /// A whole part number or national stock number, with or without its dashes.
    number: String,
}

#[tool_router]
impl Tools {
    #[tool(
        description = "List the manuals in the library, with their ids, revisions and the equipment they cover.",
        annotations(title = "List manuals", read_only_hint = true, open_world_hint = false)
    )]
    async fn list_manuals(&self) -> Result<CallToolResult, ErrorData> {
        reply(self.manuals().await)
    }

    #[tool(
        description = "Search the manuals. Exact part and stock numbers come first, then codes that start with the query, then text matches. Each result has a snippet, a citation and the section it is in, with that section's approximate size.",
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
        description = "Read the section, table or parts list that a block is in, with the warnings that apply to it. A long one comes in parts: the first part starts just before the block you asked for, and next_offset continues.",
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
        description = "See one sheet of a figure: the drawing, its numbered callouts and the part that each callout points to.",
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
        description = "Find every parts-list row for a part number or national stock number, with the figure sheets that show it. Only a whole number matches; use search for part of one.",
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

#[tool_handler]
impl ServerHandler for Tools {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(
                Implementation::new("foldout", env!("CARGO_PKG_VERSION")).with_title("Foldout"),
            )
            .with_instructions(INSTRUCTIONS)
    }
}

/// What the caller can put right is a tool result, so that the model reads it.
fn reply(result: Result<Value, ApiError>) -> Result<CallToolResult, ErrorData> {
    match result {
        Ok(value) => Ok(CallToolResult::success(vec![text(&value)])),
        Err(ApiError::NotFound) => Ok(CallToolResult::error(vec![ContentBlock::text(
            "Not found. Check the id or number against a result from search or list_manuals. Material under someone else's copyright is also left out.",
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
struct Enclosing {
    block_id: String,
    id: String,
    r#type: String,
    annotation: Value,
    content: Option<Value>,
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

#[derive(PartialEq, Serialize)]
struct Callout {
    label: String,
    /// Ids of rows in `parts`. Empty when the callout's part was not found.
    parts: Vec<String>,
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
                let mut out = self.cited(&hit.manual_title, &hit.annotation, Some(&hit.content));
                let snippet: String = hit
                    .snippet
                    .iter()
                    .map(|s| match s.hit {
                        true => format!("**{}**", s.text),
                        false => s.text.clone(),
                    })
                    .collect();
                // The snippet stands in for the text, which can be long.
                out.remove("text");
                out.remove("cells");
                out.insert("snippet".into(), json!(snippet));
                out.insert("matched".into(), json!(hit.matched));
                if let Some(sheets) = sheets.get(id) {
                    out.insert("shown_on_sheets".into(), json!(sheets));
                }
                if let Some(section) = sections.get(id) {
                    out.insert("section".into(), section_summary(section));
                }
                out.into()
            })
            .collect();
        let mut out = json!({ "results": results });
        if results.is_empty() {
            out["note"] = json!("Nothing matched. Try fewer words, or other ones.");
        }
        Ok(out)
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

        let sizes: Vec<usize> = members.iter().map(|m| chars(m.content.as_ref())).collect();
        let asked_for = members.iter().position(|m| m.id == args.id).unwrap_or(0);
        let window = window(&sizes, asked_for, args.offset);
        let shown = &members[window.clone()];
        let first = shown.first().ok_or_else(|| {
            ApiError::Invalid(format!("The section has only {} blocks.", members.len()))
        })?;

        // The notices that apply to the first block shown are all those that
        // apply to any block shown and are not themselves shown.
        let Json(context) =
            read::get_block(State(self.state.clone()), Path(first.id.clone())).await?;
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
                .filter(|m| m.id != around.id)
                .map(|m| {
                    let mut block = block(&m.annotation, m.content.as_ref());
                    if let Some(refs) = &m.refs {
                        block.insert("references".into(), refs.clone());
                    }
                    block
                })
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
        let path = Path((args.manual_id, args.figure, args.sheet.unwrap_or(1)));
        let Json(found) = read::get_figure_sheet(State(self.state.clone()), path).await?;
        let sheet = &found.sheet.annotation;

        let rows: HashSet<String> = found
            .part_rows
            .iter()
            .map(|r| block_id(&r.annotation))
            .collect();
        // A number that is printed at several places on the sheet is listed once.
        let mut callouts: Vec<Callout> = Vec::new();
        for callout in &found.callouts {
            let callout = Callout {
                label: printed(callout.content.as_ref()).to_owned(),
                parts: link_targets(&callout.annotation)
                    .filter(|target| rows.contains(*target))
                    .map(str::to_owned)
                    .collect(),
            };
            if !callouts.contains(&callout) {
                callouts.push(callout);
            }
        }
        let on_sheet: HashSet<&String> = callouts.iter().flat_map(|c| &c.parts).collect();
        let parts: Vec<_> = found
            .part_rows
            .iter()
            .filter(|r| on_sheet.contains(&block_id(&r.annotation)))
            .map(|r| block(&r.annotation, r.content.as_ref()))
            .collect();

        let mut out = json!({
            "manual": self.manual_of(sheet).await?,
            "url_of_block": self.url("{id}"),
            "figure": block(&found.figure.annotation, found.figure.content.as_ref()),
            "sheet": block(sheet, found.sheet.content.as_ref()),
            "callouts": callouts,
            "parts": parts,
        });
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
        let Json(rows) =
            search::resolve_part(State(self.state.clone()), Path(args.number.clone())).await?;
        if rows.is_empty() {
            return Err(ApiError::Invalid(format!(
                "No parts list has {}. Use search to look for part of a number, or for a description.",
                args.number
            )));
        }
        let ids: Vec<String> = rows.iter().map(|r| block_id(&r.annotation)).collect();
        let sheets = self.sheets_showing(&ids).await?;
        let rows: Vec<_> = rows
            .iter()
            .zip(&ids)
            .map(|(row, id)| {
                let mut out = self.cited(&row.manual_title, &row.annotation, Some(&row.content));
                if let Some(sheets) = sheets.get(id) {
                    out.insert("shown_on_sheets".into(), json!(sheets));
                }
                out
            })
            .collect();
        Ok(json!({ "rows": rows }))
    }

    async fn enclosing(&self, ids: &[String]) -> Result<HashMap<String, Enclosing>, sqlx::Error> {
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
    async fn picture(&self, sheet: &Block) -> Result<Option<ContentBlock>, sqlx::Error> {
        let Some(image) = sheet.annotation["data"]["image"].as_str() else {
            return Ok(None);
        };
        let found: Option<(String, Vec<u8>)> = sqlx::query_as(
            "SELECT a.content_type, a.bytes
             FROM manuals m JOIN assets a ON a.manual_id = m.id
             WHERE m.id = $1 AND m.visibility = 'public'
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
        Ok(found.map(|(kind, bytes)| ContentBlock::image(BASE64_STANDARD.encode(bytes), kind)))
    }

    async fn manual_of(&self, annotation: &Value) -> Result<Value, ApiError> {
        let id = annotation["document_id"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        let Json(manual) = read::get_manual(State(self.state.clone()), Path(id)).await?;
        Ok(manual_summary(&manual.document))
    }

    /// A block with the manual it is from, for results that mix manuals.
    fn cited(
        &self,
        manual_title: &str,
        annotation: &Value,
        content: Option<&Value>,
    ) -> Map<String, Value> {
        let mut out = block(annotation, content);
        out.insert(
            "manual".into(),
            json!({
                "id": annotation["document_id"],
                "title": manual_title,
                "revision": annotation["revision"],
            }),
        );
        if let Some(url) = self.url(&block_id(annotation)) {
            out.insert("url".into(), json!(url));
        }
        out
    }

    /// The page on the website that shows a block where it is printed.
    fn url(&self, id: &str) -> Option<String> {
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
    out.insert("bbox".into(), annotation["anchor"]["bbox"].clone());
    if let Some(continued) = annotation.get("continued") {
        out.insert("continued".into(), continued.clone());
    }
    if let Some(facts) = annotation["data"].as_object() {
        let useful = facts.iter().filter(|(name, value)| {
            !UNUSED_FACTS.contains(&name.as_str())
                && !value.is_null()
                && value.as_array().is_none_or(|a| !a.is_empty())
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
        _ => {
            out.insert("text".into(), json!(printed(content)));
        }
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

fn section_summary(section: &Enclosing) -> Value {
    json!({
        "id": section.id,
        "type": section.r#type,
        "title": title(&section.annotation, section.content.as_ref()),
        // Ids and positions add about 200 characters to each block's text, and
        // a token is about 4 characters.
        "approx_tokens": (section.chars + 200 * section.blocks) / 4,
    })
}

/// The heading as printed, or the parser's name for a part without one.
fn title(annotation: &Value, content: Option<&Value>) -> String {
    match printed(content) {
        "" => annotation["data"]["title"].as_str().unwrap_or_default(),
        heading => heading,
    }
    .to_owned()
}

fn printed(content: Option<&Value>) -> &str {
    content.and_then(|c| c["text"].as_str()).unwrap_or_default()
}

fn chars(content: Option<&Value>) -> usize {
    printed(content).chars().count()
}

fn block_id(annotation: &Value) -> String {
    annotation["block_id"]
        .as_str()
        .unwrap_or_default()
        .to_owned()
}

fn link_targets(annotation: &Value) -> impl Iterator<Item = &str> {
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

        let long = [5_000; 10];
        assert_eq!(window(&long, 0, None), 0..2);
        assert_eq!(window(&long, 6, None), 6..8);
        assert_eq!(window(&[1_000; 20], 6, None), 4..16);
        assert_eq!(window(&long, 0, Some(9)), 9..10);
        assert_eq!(window(&[50_000, 10], 0, None), 0..1);
    }
}
