//! Tools that show something to the person in the chat, through the MCP Apps
//! extension: <https://modelcontextprotocol.io/extensions/apps>. A client that
//! supports it draws `VIEW` in a frame and hands it the tool's result. Its source
//! is in `web/src/views`.
//!
//! The model is told in a sentence what is on show. What the view draws goes in
//! the result's `_meta`, which costs the model nothing.

use std::collections::HashSet;

use axum::{
    Json,
    extract::{Path, State},
};
use rmcp::{
    ErrorData,
    handler::server::wrapper::Parameters,
    model::{
        CallToolResult, ContentBlock, JsonObject, MetaObject, Resource, ResourceContents, Tool,
    },
    schemars, tool, tool_router,
};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::FromRow;

use crate::{
    error::ApiError,
    mcp::{Tools, block_id, link_targets, printed, reply},
    read::{self, Block, FigureSheet},
};

const VIEW: &str = include_str!("../views/view.html");
const VIEW_URIS: &str = "ui://foldout/";
const VIEW_TYPE: &str = "text/html;profile=mcp-app";

/// Where a result carries what the view draws.
const DATA_KEY: &str = "foldout/view";

#[derive(Deserialize, schemars::JsonSchema)]
struct ShowFigureArgs {
    /// The manual's id.
    manual_id: String,
    /// The figure's number as printed.
    figure: String,
    /// The default is the first sheet that has one of `items`.
    sheet: Option<i32>,
    /// Item numbers to highlight.
    #[serde(default)]
    items: Vec<String>,
    /// See `shown`.
    #[serde(default)]
    #[schemars(skip)]
    for_view: bool,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct ShowPartsArgs {
    /// Ids of parts-list rows, from one manual or several.
    #[serde(default)]
    ids: Vec<String>,
    /// To show a figure's whole list instead: the manual's id.
    manual_id: Option<String>,
    /// And the figure's number.
    figure: Option<String>,
    #[serde(default)]
    #[schemars(skip)]
    for_view: bool,
}

#[derive(Deserialize, schemars::JsonSchema)]
struct ShowChecklistArgs {
    /// The id of a maintenance table, or of a row in it.
    id: String,
    /// Show only the checks due at this interval, as printed, such as "8 hrs".
    frequency: Option<String>,
    #[serde(default)]
    #[schemars(skip)]
    for_view: bool,
}

#[tool_router(router = views_router, vis = "pub(crate)")]
impl Tools {
    #[tool(
        description = "Show the user a figure in the chat: the drawing, with callouts linked to its parts. Use it when they would want to see where something is. To read a figure yourself, use get_figure.",
        annotations(title = "Show a figure", read_only_hint = true, open_world_hint = false),
        meta = view_of("show_figure")
    )]
    async fn show_figure(
        &self,
        Parameters(args): Parameters<ShowFigureArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        let for_view = args.for_view;
        shown(self.figure_view(args).await, for_view)
    }

    #[tool(
        description = "Show the user a table of parts in the chat, to filter, set quantities in and send back as a pick list. Use it for the parts that a job needs, or for a figure's parts list.",
        annotations(title = "Show parts", read_only_hint = true, open_world_hint = false),
        meta = view_of("show_parts")
    )]
    async fn show_parts(
        &self,
        Parameters(args): Parameters<ShowPartsArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        let for_view = args.for_view;
        shown(self.parts_view(args).await, for_view)
    }

    #[tool(
        description = "Show the user a maintenance table (actions with their frequency) in the chat, as a checklist to tick off, with its warnings.",
        annotations(
            title = "Show a checklist",
            read_only_hint = true,
            open_world_hint = false
        ),
        meta = view_of("show_checklist")
    )]
    async fn show_checklist(
        &self,
        Parameters(args): Parameters<ShowChecklistArgs>,
    ) -> Result<CallToolResult, ErrorData> {
        let for_view = args.for_view;
        shown(self.checklist_view(args).await, for_view)
    }
}

/// Something to draw, and what the model is told about it.
struct View {
    data: Value,
    summary: String,
}

/// Some clients leave `_meta` out of what they hand to the view. The view then
/// calls the tool again with `for_view`, which is not in the tool's schema, and
/// gets the data as text, which every client passes on.
fn shown(view: Result<View, ApiError>, for_view: bool) -> Result<CallToolResult, ErrorData> {
    let View { data, summary } = match view {
        Ok(view) => view,
        Err(error) => return reply(Err(error)),
    };
    if for_view {
        return reply(Ok(data));
    }
    let mut text = format!(
        "{summary}\nIf your client draws interactive views, the user is looking at this now, so do not repeat its contents."
    );
    if let Some(url) = data["url"].as_str() {
        text += &format!(" If not, give them the link: {url}");
    }
    let mut meta = JsonObject::new();
    meta.insert(DATA_KEY.into(), data);
    Ok(CallToolResult::success(vec![ContentBlock::text(text)]).with_meta(Some(MetaObject(meta))))
}

fn view_of(tool: &str) -> MetaObject {
    object(json!({ "ui": { "resourceUri": format!("{VIEW_URIS}{tool}") } }))
}

fn object(value: Value) -> MetaObject {
    match value {
        Value::Object(map) => MetaObject(map),
        _ => MetaObject::new(),
    }
}

/// One for each show tool.
pub fn resources() -> Vec<Resource> {
    let tools = Tools::views_router().list_all();
    let view = |tool: &Tool| {
        Resource::new(format!("{VIEW_URIS}{}", tool.name), tool.name.clone())
            .with_description(format!("Draws what {} returns", tool.name))
            .with_mime_type(VIEW_TYPE)
    };
    tools.iter().map(view).collect()
}

impl Tools {
    /// All the views are one file, which is told the tool that it is for. Only
    /// drawings come from elsewhere: the website.
    pub(crate) fn view(&self, uri: &str) -> Option<ResourceContents> {
        let known = resources().into_iter().find(|r| r.uri == uri)?;
        let html = VIEW.replacen(
            "data-tool=\"\"",
            &format!("data-tool=\"{}\"", known.name),
            1,
        );
        let from: Vec<_> = self.state.web_url.iter().collect();
        let contents = ResourceContents::text(html, uri)
            .with_mime_type(VIEW_TYPE)
            .with_meta(object(json!({
                // The view draws its own edge.
                "ui": { "csp": { "resourceDomains": from }, "prefersBorder": false }
            })));
        Some(contents)
    }

    async fn sheet(
        &self,
        manual_id: &str,
        figure: &str,
        sheet: i32,
    ) -> Result<FigureSheet, ApiError> {
        let path = Path((manual_id.to_owned(), figure.to_owned(), sheet));
        let Json(found) = read::get_figure_sheet(State(self.state.clone()), path).await?;
        Ok(found)
    }

    async fn figure_view(&self, args: ShowFigureArgs) -> Result<View, ApiError> {
        let first = args.sheet.unwrap_or(1);
        let mut found = self.sheet(&args.manual_id, &args.figure, first).await?;
        let sheets = found.sheet.annotation["data"]["sheets"]
            .as_i64()
            .unwrap_or(1) as i32;
        let has_item = |found: &FigureSheet| {
            found
                .callouts
                .iter()
                .any(|c| args.items.iter().any(|item| *item == item_of(c)))
        };
        if args.sheet.is_none() && !args.items.is_empty() && !has_item(&found) {
            for sheet in 2..=sheets {
                match self.sheet(&args.manual_id, &args.figure, sheet).await {
                    Ok(other) if has_item(&other) => {
                        found = other;
                        break;
                    }
                    Ok(_) | Err(ApiError::NotFound) => {}
                    Err(error) => return Err(error),
                }
            }
        }

        let sheet = &found.sheet.annotation;
        let rows: HashSet<String> = found
            .part_rows
            .iter()
            .map(|r| block_id(&r.annotation))
            .collect();
        let callouts: Vec<Value> = found
            .callouts
            .iter()
            .map(|c| {
                let points: Vec<&Value> = c.annotation["data"]["targets"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|t| &t["point"])
                    .collect();
                json!({
                    "label": printed(c.content.as_ref()),
                    "item": item_of(c),
                    "bbox": c.annotation["anchor"]["bbox"],
                    "points": points,
                    "parts": link_targets(&c.annotation)
                        .filter(|id| rows.contains(*id))
                        .collect::<Vec<_>>(),
                })
            })
            .collect();
        let linked: HashSet<&str> = found
            .callouts
            .iter()
            .flat_map(|c| link_targets(&c.annotation))
            .collect();
        let on_sheet = |row: &&Block| linked.contains(block_id(&row.annotation).as_str());
        let parts: Vec<Value> = found
            .part_rows
            .iter()
            .filter(on_sheet)
            .map(|r| self.part_line(r))
            .collect();

        let manual = self.manual_of(sheet).await?;
        let title = &found.figure.annotation["data"]["title"];
        let number = sheet["data"]["sheet"].as_i64().unwrap_or(1);
        let mut summary = format!(
            "Figure {}, sheet {number} of {sheets}: {}. {} parts are called out on it.",
            args.figure,
            title.as_str().unwrap_or_default(),
            parts.len(),
        );
        if !args.items.is_empty() {
            let (lit, missing): (Vec<&str>, Vec<&str>) = args
                .items
                .iter()
                .map(String::as_str)
                .partition(|item| callouts.iter().any(|c| c["item"] == *item));
            if !lit.is_empty() {
                summary += &format!(" Highlighted: item {}.", lit.join(", "));
            }
            if !missing.is_empty() {
                summary += &format!(" Not on this sheet: item {}.", missing.join(", "));
            }
        }
        let image = sheet["data"]["image"].as_str().and_then(|path| {
            let site = self.state.web_url.as_ref()?;
            Some(format!("{site}/manuals/{}/files/{path}", args.manual_id))
        });
        Ok(View {
            data: json!({
                "kind": "figure",
                "manual": manual,
                "url": self.url(&block_id(sheet)),
                "figure": args.figure,
                "title": title,
                "sheet": number,
                "sheets": sheets,
                "page": sheet["anchor"]["page"],
                "image": image,
                "view_box": sheet["data"]["view_box"],
                "drawn": sheet["anchor"]["bbox"],
                "callouts": callouts,
                "parts": parts,
                "highlight": args.items,
            }),
            summary,
        })
    }

    async fn parts_view(&self, args: ShowPartsArgs) -> Result<View, ApiError> {
        let (key, figure) = match (&args.manual_id, &args.figure) {
            (Some(_), Some(figure)) => (Some(format!("fig-{figure}/parts")), Some(figure)),
            _ if args.ids.is_empty() => {
                return Err(ApiError::Invalid(
                    "Give the ids of parts-list rows, or a manual_id and a figure.".into(),
                ));
            }
            _ => (None, None),
        };
        #[derive(FromRow)]
        struct Row {
            #[sqlx(flatten)]
            block: Block,
            manual: String,
        }
        // The ids may also be those of whole parts lists.
        let rows: Vec<Row> = sqlx::query_as(
            "SELECT b.annotation, b.content,
                    coalesce(m.document ->> 'short_title', m.title) AS manual
             FROM open_blocks b JOIN manuals m ON m.id = b.manual_id
             LEFT JOIN open_blocks list ON list.id = b.parent_id
             WHERE b.type = 'part_row'
               AND (b.id = ANY ($1) OR b.parent_id = ANY ($1)
                    OR (b.manual_id = $2 AND list.key = $3))
             ORDER BY m.title, b.manual_id, b.seq",
        )
        .bind(&args.ids)
        .bind(&args.manual_id)
        .bind(key)
        .fetch_all(&self.state.pool)
        .await?;
        let first = rows.first().ok_or(ApiError::NotFound)?;

        let manuals: HashSet<&str> = rows.iter().map(|r| r.manual.as_str()).collect();
        let title = match figure {
            Some(figure) => format!("Parts list for figure {figure}"),
            None => "Parts".to_owned(),
        };
        let parts: Vec<Value> = rows
            .iter()
            .map(|r| {
                let mut part = self.part_line(&r.block);
                part["manual"] = json!(r.manual);
                part["figure"] = r.block.annotation["data"]["figure"].clone();
                part
            })
            .collect();
        let url = figure
            .and_then(|_| first.block.annotation["parent_id"].as_str())
            .and_then(|list| self.url(list));
        let count = parts.len();
        let rows = if count == 1 { "row" } else { "rows" };
        let from: Vec<&str> = manuals.into_iter().collect();
        Ok(View {
            summary: format!("{title}: {count} {rows} from {}.", from.join(", ")),
            data: json!({ "kind": "parts", "title": title, "url": url, "parts": parts }),
        })
    }

    async fn checklist_view(&self, args: ShowChecklistArgs) -> Result<View, ApiError> {
        let not_a_checklist = || {
            ApiError::Invalid(
                "That is not a maintenance table with a frequency for each action. Find one with search, or read this with get_section.".into(),
            )
        };
        let table = self
            .enclosing(std::slice::from_ref(&args.id))
            .await?
            .remove(&args.id)
            .ok_or(ApiError::NotFound)?;
        if table.r#type != "table" {
            return Err(not_a_checklist());
        }
        #[derive(FromRow)]
        struct Row {
            #[sqlx(flatten)]
            block: Block,
            depth: i32,
        }
        // A heading in the table holds the rows under it.
        let rows: Vec<Row> = sqlx::query_as(
            "WITH RECURSIVE down AS (
                 SELECT id, 0 AS depth FROM open_blocks WHERE parent_id = $1
                 UNION ALL
                 SELECT b.id, down.depth + 1 FROM down JOIN open_blocks b ON b.parent_id = down.id
             )
             SELECT b.annotation, b.content, down.depth
             FROM down JOIN open_blocks b ON b.id = down.id ORDER BY b.seq",
        )
        .bind(&table.id)
        .fetch_all(&self.state.pool)
        .await?;
        let Json(context) =
            read::get_block(State(self.state.clone()), Path(table.id.clone())).await?;

        let notice = |b: &Block| {
            json!({
                "severity": b.annotation["data"]["severity"],
                "text": printed(b.content.as_ref()),
            })
        };
        let mut notices: Vec<Value> = context.notices.iter().map(notice).collect();
        let mut frequencies: Vec<&str> = Vec::new();
        let mut lines: Vec<Value> = Vec::new();
        for Row { block: row, depth } in &rows {
            let data = &row.annotation["data"];
            let cell = row
                .content
                .as_ref()
                .and_then(|c| c["fields"]["cells"][0].as_str())
                .unwrap_or_else(|| printed(row.content.as_ref()));
            match (row.annotation["type"].as_str(), data["kind"].as_str()) {
                (Some("notice"), _) => notices.push(notice(row)),
                (_, Some("header")) => {}
                (_, Some("heading")) => {
                    lines.push(json!({ "kind": "heading", "depth": depth, "text": cell }))
                }
                _ => match data["frequency"].as_str() {
                    Some(frequency) => {
                        if !frequencies.contains(&frequency) {
                            frequencies.push(frequency);
                        }
                        lines.push(json!({
                            "kind": "step",
                            "depth": depth,
                            "id": block_id(&row.annotation),
                            "text": cell,
                            "frequency": frequency,
                        }));
                    }
                    None => lines.push(json!({ "kind": "note", "depth": depth, "text": cell })),
                },
            }
        }
        if frequencies.is_empty() {
            return Err(not_a_checklist());
        }
        if let Some(asked) = &args.frequency
            && !frequencies.contains(&asked.as_str())
        {
            return Err(ApiError::Invalid(format!(
                "The table has no checks for \"{asked}\". It has: {}.",
                frequencies.join(", ")
            )));
        }

        let title = printed(table.content.as_ref());
        let steps = lines
            .iter()
            .filter(|l| l["kind"] == "step")
            .filter(|l| {
                args.frequency
                    .as_ref()
                    .is_none_or(|f| l["frequency"] == **f)
            })
            .count();
        let mut summary = format!("{title}: {steps} checks to tick off.");
        for notice in &notices {
            summary += &format!("\n{}", notice["text"].as_str().unwrap_or_default());
        }
        Ok(View {
            summary,
            data: json!({
                "kind": "checklist",
                "manual": self.manual_of(&table.annotation).await?,
                "url": self.url(&table.id),
                "title": title,
                "page": table.annotation["anchor"]["page"],
                "notices": notices,
                "lines": lines,
                "frequencies": frequencies,
                "frequency": args.frequency,
            }),
        })
    }

    fn part_line(&self, row: &Block) -> Value {
        let data = &row.annotation["data"];
        let id = block_id(&row.annotation);
        json!({
            "id": id,
            "url": self.url(&id),
            "item": data["item"],
            "indent": data["indent"],
            "part_number": data["part_number"],
            "cagec": data["cagec"],
            "nsns": data["nsns"],
            "quantity": data["quantity"],
            "usable_on": data["usable_on"],
            "description": row.content.as_ref()
                .and_then(|c| c["fields"]["description"].as_str())
                .unwrap_or_else(|| printed(row.content.as_ref())),
        })
    }
}

/// The item number in a callout, which may be printed with more around it.
fn item_of(callout: &Block) -> &str {
    callout.annotation["data"]["item"]
        .as_str()
        .unwrap_or_else(|| printed(callout.content.as_ref()))
}
