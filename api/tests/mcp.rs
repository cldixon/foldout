//! Calls the MCP endpoint as a client does. Runs against a real Postgres, like
//! `api.rs`.

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use foldout_api::{AppState, Files, router};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;

const TOKEN: &str = "test-token";

async fn send(app: &Router, request: Request<Body>) -> (StatusCode, Value) {
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

async fn rpc(app: &Router, method: &str, params: Value) -> Value {
    let body = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
    let request = Request::post("/mcp")
        .header(header::HOST, "api.example.com")
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::ACCEPT, "application/json, text/event-stream")
        .body(Body::from(body.to_string()))
        .unwrap();
    let (status, answer) = send(app, request).await;
    assert_eq!(status, StatusCode::OK, "{answer}");
    answer["result"].clone()
}

/// The content of a tool's answer, and whether it is an error.
async fn call(app: &Router, tool: &str, arguments: Value) -> (Vec<Value>, bool) {
    let result = rpc(
        app,
        "tools/call",
        json!({ "name": tool, "arguments": arguments }),
    )
    .await;
    (
        result["content"].as_array().unwrap().clone(),
        result["isError"] == true,
    )
}

async fn answer(app: &Router, tool: &str, arguments: Value) -> Value {
    let (content, failed) = call(app, tool, arguments).await;
    assert!(!failed, "{content:?}");
    serde_json::from_str(content[0]["text"].as_str().unwrap()).unwrap()
}

fn block(id: &str, key: &str, kind: &str, parent: Option<&str>, data: Value, text: &str) -> Value {
    json!({
        "annotation": {
            "block_id": id, "document_id": "tm-1", "revision": "2000-08-15", "key": key,
            "type": kind, "parent_id": parent, "order": 0,
            "anchor": { "page": 29, "bbox": [0, 0, 10, 10] }, "links": [], "data": data,
            "public": true,
        },
        "content": { "block_id": id, "tenant_id": "open_library", "text": text },
    })
}

fn blocks() -> Vec<Value> {
    let mut blocks = vec![
        block("sec", "s1", "section", None, json!({}), "1. Battery"),
        block(
            "warn",
            "s1/w",
            "notice",
            Some("sec"),
            json!({ "severity": "warning" }),
            "WARNING! Acid.",
        ),
        block(
            "step",
            "s1/a",
            "paragraph",
            Some("sec"),
            json!({ "marker": "a." }),
            "a. Remove the cable. See figure 3.",
        ),
        block(
            "fig",
            "fig-3",
            "figure",
            Some("sec"),
            json!({ "figure": "3", "sheets": 1 }),
            "Figure 3",
        ),
        block(
            "sheet",
            "fig-3/sheet-1",
            "figure_sheet",
            Some("fig"),
            json!({ "figure": "3", "sheet": 1, "image": "figures/3.svg" }),
            "Sheet 1",
        ),
        block(
            "call",
            "fig-3/sheet-1/callout-1",
            "callout",
            Some("sheet"),
            json!({}),
            "1",
        ),
        block(
            "list",
            "fig-3/parts",
            "parts_list",
            Some("sec"),
            json!({}),
            "FIGURE 3",
        ),
        block(
            "row",
            "fig-3/parts/1",
            "part_row",
            Some("list"),
            json!({ "part_number": "88-21210", "nsns": ["6150-01-414-9801"] }),
            "1 88-21210 CABLE, battery",
        ),
    ];
    blocks[2]["annotation"]["links"] =
        json!([{ "type": "reference", "target": "fig", "ref": "figure 3" }]);
    blocks[5]["annotation"]["links"] = json!([{ "type": "callout", "target": "row" }]);
    blocks
}

async fn library(pool: PgPool, visibility: &str, blocks: Vec<Value>) -> Router {
    let state = AppState::new(pool, Files::in_memory(), Some(TOKEN.into()))
        .with_web_url(Some("https://example.com/".into()));
    let app = router(state);
    let bundle = json!({
        "document": {
            "document_id": "tm-1", "title": "Generator parts", "short_title": "Parts",
            "revision": "2000-08-15", "source": { "visibility": visibility, "page_count": 162 },
            "pages": [{ "page": 29, "image": "pages/29.png", "public": true }],
        },
        "blocks": blocks,
    });
    let request = Request::post("/v1/ingest")
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
        .body(Body::from(bundle.to_string()))
        .unwrap();
    let (status, report) = send(&app, request).await;
    assert_eq!(status, StatusCode::OK, "{report}");
    for (path, kind) in [
        ("figures/3.svg", "image/svg+xml"),
        ("pages/29.png", "image/png"),
    ] {
        let request = Request::put(format!("/v1/manuals/tm-1/assets/{path}"))
            .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
            .header(header::CONTENT_TYPE, kind)
            .body(Body::from(path))
            .unwrap();
        send(&app, request).await;
    }
    app
}

fn ids(blocks: &Value) -> Vec<&str> {
    let blocks = blocks.as_array().unwrap();
    blocks.iter().map(|b| b["id"].as_str().unwrap()).collect()
}

#[sqlx::test]
async fn introduces_itself_and_its_tools(pool: PgPool) {
    let app = library(pool, "public", blocks()).await;
    let hello = json!({
        "protocolVersion": "2025-06-18", "capabilities": {},
        "clientInfo": { "name": "test", "version": "1" },
    });
    let info = rpc(&app, "initialize", hello).await;
    assert_eq!(info["serverInfo"]["name"], "foldout");
    assert!(info["instructions"].as_str().unwrap().contains("Cite"));

    let tools = rpc(&app, "tools/list", json!({})).await["tools"].clone();
    let tools = tools.as_array().unwrap();
    assert_eq!(tools.len(), 8);
    assert!(
        tools
            .iter()
            .all(|t| t["annotations"]["readOnlyHint"] == true)
    );

    // Every chat that has the server connected pays for these.
    let size = info["instructions"].as_str().unwrap().len() + json!(tools).to_string().len();
    assert!(
        size < 5_700,
        "the definitions have grown to {size} characters"
    );
    let search = tools.iter().find(|t| t["name"] == "search").unwrap();
    assert_eq!(search["inputSchema"]["required"], json!(["query"]));
    assert_eq!(
        search["inputSchema"]["properties"]["limit"],
        json!({ "description": "Up to 25. Default 10.", "type": "integer" })
    );
}

#[sqlx::test]
async fn searches_and_reads_with_citations(pool: PgPool) {
    let app = library(pool, "public", blocks()).await;
    let manuals = answer(&app, "list_manuals", json!({})).await;
    assert_eq!(manuals["manuals"][0]["id"], "tm-1");

    let found = answer(&app, "search", json!({ "query": "remove" })).await;
    let hit = &found["results"][0];
    assert_eq!(hit["id"], "step");
    assert_eq!(hit["manual"], "tm-1");
    assert_eq!(
        found["manuals"],
        json!({ "tm-1": { "title": "Parts", "revision": "2000-08-15" } })
    );
    assert_eq!(hit["page"], 29);
    assert_eq!(found["url_of_block"], "https://example.com/blocks/{id}");
    assert_eq!(hit["snippet"], "a. Remove the cable. See figure 3.");
    assert_eq!(hit["section"]["id"], "sec");
    assert!(hit["section"]["approx_tokens"].as_i64().unwrap() > 0);

    let section = answer(&app, "get_section", json!({ "id": "step" })).await;
    assert_eq!(section["section"]["id"], "sec");
    assert_eq!(
        ids(&section["blocks"]),
        ["warn", "step", "fig", "sheet", "list", "row"]
    );
    assert_eq!(section["blocks"][1]["references"][0]["id"], "fig");
    assert_eq!(section["next_offset"], Value::Null);

    // A warning still comes along when reading starts after it.
    for request in [json!({ "id": "sec", "offset": 2 }), json!({ "id": "row" })] {
        let part = answer(&app, "get_section", request).await;
        assert_eq!(ids(&part["notices"]), ["warn"]);
    }
    // A part is described by its facts, and an exact number says so.
    let found = answer(&app, "search", json!({ "query": "88-21210" })).await;
    assert_eq!(found["results"][0]["part_number"], "88-21210");
    assert_eq!(found["results"][0]["matched"], "identifier");

    let past_the_end = json!({ "id": "sec", "offset": 99 });
    assert!(call(&app, "get_section", past_the_end).await.1);
}

#[sqlx::test]
async fn shows_figures_and_parts(pool: PgPool) {
    let app = library(pool, "public", blocks()).await;
    let request = json!({ "manual_id": "tm-1", "figure": "3" });
    let (content, _) = call(&app, "get_figure", request).await;
    let figure: Value = serde_json::from_str(content[0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(figure["parts"][0]["callouts"], json!(["1"]));
    assert_eq!(figure["parts"][0]["part_number"], "88-21210");
    // The drawing is an SVG, so its page is sent. This is "pages/29.png".
    assert_eq!(content[1]["mimeType"], "image/png");
    assert_eq!(content[1]["data"], "cGFnZXMvMjkucG5n");

    for number in ["88-21210", "8821210", "6150-01-414-9801"] {
        let part = answer(&app, "resolve_part", json!({ "number": number })).await;
        assert_eq!(part["rows"][0]["id"], "row");
        assert_eq!(part["rows"][0]["shown_on_sheets"], json!([1]));
    }
    assert!(
        call(&app, "resolve_part", json!({ "number": "21210" }))
            .await
            .1
    );
}

#[sqlx::test]
async fn says_how_to_put_a_request_right(pool: PgPool) {
    let app = library(pool, "public", blocks()).await;
    let figure = |number, sheet| json!({ "manual_id": "tm-1", "figure": number, "sheet": sheet });
    assert!(!call(&app, "get_figure", figure("Figure 3", 1)).await.1);
    for (tool, request, advice) in [
        ("get_figure", figure("3", 2), "sheets 1 to 1"),
        (
            "get_figure",
            figure("9", 1),
            "Figure 9 is not in this manual",
        ),
        (
            "get_figure",
            json!({ "manual_id": "x", "figure": "3" }),
            "list_manuals",
        ),
        (
            "search",
            json!({ "query": "cable", "manual_id": "x" }),
            "list_manuals",
        ),
        ("resolve_part", json!({ "number": "--" }), "empty"),
        ("resolve_part", json!({ "number": "88-2" }), "Search"),
    ] {
        let (content, failed) = call(&app, tool, request).await;
        let text = content[0]["text"].as_str().unwrap();
        assert!(failed && text.contains(advice), "{tool}: {text}");
    }
}

#[sqlx::test]
async fn gives_a_table_its_headings_once_and_a_long_section_in_parts(pool: PgPool) {
    let row = |i: usize, kind: &str, cells: Value| {
        let (id, key) = (format!("r{i:03}"), format!("t1/{i}"));
        let mut row = block(
            &id,
            &key,
            "table_row",
            Some("table"),
            json!({ "kind": kind }),
            "x",
        );
        row["annotation"]["order"] = json!(i);
        row["content"]["fields"] = json!({ "cells": cells });
        row
    };
    let columns = json!(["Action", "Frequency"]);
    let table = json!({ "table": "1", "title": "Pumps", "columns": columns });
    let mut blocks = vec![block("table", "t1", "table", None, table, "Table 1. Pumps")];
    blocks.push(row(0, "header", columns.clone()));
    blocks.extend((1..=400).map(|i| row(i, "row", json!(["Check the pump.", "yr"]))));
    let app = library(pool, "public", blocks).await;

    let mut read = Vec::new();
    let mut request = json!({ "id": "table" });
    loop {
        let part = answer(&app, "get_section", request).await;
        assert_eq!(part["section"]["columns"], columns);
        // Short rows count by their size as sent, not by their few words.
        assert!(part.to_string().len() < 21_000);
        read.extend(ids(&part["blocks"]).into_iter().map(str::to_owned));
        if part["next_offset"].is_null() {
            break;
        }
        request = json!({ "id": "table", "offset": part["next_offset"] });
    }
    let rows: Vec<String> = (1..=400).map(|i| format!("r{i:03}")).collect();
    assert_eq!(read, rows);
}

#[sqlx::test]
async fn never_serves_withheld_blocks(pool: PgPool) {
    let mut withheld = blocks();
    for i in [2, 7] {
        withheld[i]["annotation"]["public"] = json!(false);
    }
    // This one holds a drawing: neither it nor its page may be shown.
    withheld[4]["annotation"]["public"] = json!(false);
    let app = library(pool, "public", withheld).await;

    let section = answer(&app, "get_section", json!({ "id": "sec" })).await;
    assert_eq!(ids(&section["blocks"]), ["warn", "fig", "list"]);
    for query in ["remove", "88-21210"] {
        let found = answer(&app, "search", json!({ "query": query })).await;
        assert_eq!(found["results"], json!([]));
    }
    for (tool, request) in [
        ("get_section", json!({ "id": "step" })),
        ("get_section", json!({ "id": "row" })),
        ("resolve_part", json!({ "number": "88-21210" })),
        ("get_figure", json!({ "manual_id": "tm-1", "figure": "3" })),
        ("show_figure", json!({ "manual_id": "tm-1", "figure": "3" })),
        ("show_parts", json!({ "ids": ["row", "list"] })),
    ] {
        let (content, failed) = call(&app, tool, request).await;
        assert!(failed, "{tool}: {content:?}");
        assert_eq!(content.len(), 1);
    }
}

#[sqlx::test]
async fn never_serves_private_manuals(pool: PgPool) {
    let app = library(pool, "private", blocks()).await;
    let manuals = answer(&app, "list_manuals", json!({})).await;
    assert_eq!(manuals["manuals"], json!([]));
    let found = answer(&app, "search", json!({ "query": "battery" })).await;
    assert_eq!(found["results"], json!([]));
    for (tool, request) in [
        ("get_section", json!({ "id": "sec" })),
        ("get_figure", json!({ "manual_id": "tm-1", "figure": "3" })),
        ("show_figure", json!({ "manual_id": "tm-1", "figure": "3" })),
        ("show_parts", json!({ "ids": ["row", "list"] })),
        ("resolve_part", json!({ "number": "88-21210" })),
    ] {
        assert!(call(&app, tool, request).await.1, "{tool}");
    }
}

/// What a view gets to draw, and what the model is told.
async fn show(app: &Router, tool: &str, mut arguments: Value) -> (Value, String) {
    let request = json!({ "name": tool, "arguments": arguments });
    let result = rpc(app, "tools/call", request).await;
    let data = result["_meta"]["foldout/view"].clone();
    let told = result["content"][0]["text"].as_str().unwrap().to_owned();
    assert!(result["isError"] != true, "{told}");
    // A client that drops `_meta` lets the view ask for the same as text.
    arguments["for_view"] = json!(true);
    assert_eq!(answer(app, tool, arguments).await, data);
    (data, told)
}

#[sqlx::test]
async fn serves_a_view_for_each_show_tool(pool: PgPool) {
    let app = library(pool, "public", blocks()).await;
    let tools = rpc(&app, "tools/list", json!({})).await["tools"].clone();
    let mut views = 0;
    for tool in tools.as_array().unwrap() {
        assert!(!tool["inputSchema"].to_string().contains("for_view"));
        let Some(uri) = tool["_meta"]["ui"]["resourceUri"].as_str() else {
            continue;
        };
        views += 1;
        let read = rpc(&app, "resources/read", json!({ "uri": uri })).await;
        let view = &read["contents"][0];
        assert_eq!(view["mimeType"], "text/html;profile=mcp-app");
        let html = view["text"].as_str().unwrap();
        assert!(html.contains(&format!("data-tool={}", tool["name"])));
        assert_eq!(
            view["_meta"]["ui"]["csp"]["resourceDomains"],
            json!(["https://example.com"])
        );
    }
    assert_eq!(views, 3);
    let listed = rpc(&app, "resources/list", json!({})).await;
    assert_eq!(listed["resources"].as_array().unwrap().len(), views);
}

#[sqlx::test]
async fn shows_the_user_figures_and_parts(pool: PgPool) {
    let app = library(pool, "public", blocks()).await;
    let request = json!({ "manual_id": "tm-1", "figure": "3", "items": ["1", "9"] });
    let (figure, told) = show(&app, "show_figure", request).await;
    assert_eq!(
        figure["image"],
        "https://example.com/manuals/tm-1/files/figures/3.svg"
    );
    assert_eq!(figure["callouts"][0]["parts"], json!(["row"]));
    assert_eq!(figure["parts"][0]["part_number"], "88-21210");
    assert!(told.contains("Highlighted: item 1. Not on this sheet: item 9."));
    assert!(told.contains("https://example.com/blocks/sheet"));

    for request in [
        json!({ "ids": ["row"] }),
        json!({ "ids": ["list"] }),
        json!({ "manual_id": "tm-1", "figure": "3" }),
    ] {
        let (list, _) = show(&app, "show_parts", request).await;
        assert_eq!(ids(&list["parts"]), ["row"]);
        assert_eq!(list["parts"][0]["manual"], "Parts");
    }
    for request in [json!({}), json!({ "ids": ["step"] })] {
        assert!(call(&app, "show_parts", request).await.1);
    }
}

#[sqlx::test]
async fn shows_the_user_a_checklist(pool: PgPool) {
    let mut blocks = blocks();
    let row = |id: &str, parent: &str, data: Value, cells: Value| {
        let mut row = block(id, id, "table_row", Some(parent), data, "");
        row["content"]["fields"] = json!({ "cells": cells });
        row
    };
    let step = |id, frequency| {
        let data = json!({ "kind": "row", "frequency": frequency });
        row(id, "pump", data, json!([id, frequency]))
    };
    blocks.extend([
        block("table", "t-1", "table", Some("sec"), json!({}), "Table 1."),
        row(
            "pump",
            "table",
            json!({ "kind": "heading" }),
            json!(["Pump"]),
        ),
        step("check", "8 hrs"),
        step("clean", "yr"),
    ]);
    let app = library(pool, "public", blocks).await;

    let request = json!({ "id": "check", "frequency": "yr" });
    let (list, told) = show(&app, "show_checklist", request).await;
    let texts: Vec<_> = list["lines"].as_array().unwrap().iter().collect();
    assert_eq!(texts[0]["text"], "Pump");
    assert_eq!(texts[1]["depth"], 1);
    assert_eq!(list["frequencies"], json!(["8 hrs", "yr"]));
    // The warning before the table applies to it, and the model hears of it too.
    assert_eq!(list["notices"][0]["severity"], "warning");
    assert!(told.contains("1 checks to tick off") && told.contains("WARNING! Acid."));

    for request in [
        json!({ "id": "step" }),
        json!({ "id": "table", "frequency": "day" }),
    ] {
        assert!(call(&app, "show_checklist", request).await.1);
    }
}
