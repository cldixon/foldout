//! Common parts and cited publications, against a real Postgres. `sqlx::test`
//! makes a new database for each test, using DATABASE_URL.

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

async fn get(app: &Router, uri: &str) -> Value {
    let request = Request::get(uri).body(Body::empty()).unwrap();
    let (status, body) = send(app, request).await;
    assert_eq!(status, StatusCode::OK, "{uri}: {body}");
    body
}

fn block(manual: &str, key: &str, kind: &str, order: usize, text: &str) -> Value {
    let id = format!("{manual}/{key}");
    json!({
        "annotation": {
            "block_id": id, "document_id": manual, "key": key, "type": kind, "parent_id": null,
            "order": order, "anchor": { "page": 7, "bbox": [0, order, 10, 10] }, "links": [],
            "data": {}, "public": true,
        },
        "content": { "block_id": id, "tenant_id": "open_library", "text": text },
    })
}

/// A parts-list row, given as figure, item, part number, quantity and description.
fn row(manual: &str, order: usize, facts: [&str; 5]) -> Value {
    let [figure, item, number, quantity, description] = facts;
    let key = format!("fig-{figure}/parts/{item}");
    let mut row = block(manual, &key, "part_row", order, description);
    row["annotation"]["data"] = json!({
        "figure": figure, "item": item, "part_number": number, "quantity": quantity,
        "cagec": "96906", "nsns": ["5310-00-809-4058"],
    });
    row["content"]["fields"] = json!({ "description": description });
    row
}

fn text(manual: &str, order: usize, text: &str) -> Value {
    block(manual, &format!("p-{order}"), "paragraph", order, text)
}

async fn load(app: &Router, id: &str, number: &str, visibility: &str, mut blocks: Vec<Value>) {
    let mut title = block(id, "fig-1", "figure", 90, "Figure 1");
    title["annotation"]["data"] = json!({ "title": "Frame", "figure": "1" });
    blocks.push(title);
    let bundle = json!({
        "document": {
            "document_id": id, "title": format!("Title of {id}"), "revision": "2000-08-15",
            "identifiers": [
                { "system": "Army TM", "value": number },
                { "system": "Air Force TO", "value": format!("35C2-3-{number}") },
            ],
            "source": { "visibility": visibility, "page_count": 9 }, "pages": [],
        },
        "blocks": blocks,
    });
    let request = Request::post("/v1/ingest")
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
        .body(Body::from(bundle.to_string()))
        .unwrap();
    let (status, report) = send(app, request).await;
    assert_eq!(status, StatusCode::OK, "{report}");
}

/// Two public manuals that share a washer and cite each other, and a private one.
async fn library(pool: PgPool) -> Router {
    let app = router(AppState::new(pool, Files::in_memory(), Some(TOKEN.into())));
    let mut withheld = row("a", 5, ["9", "1", "MS27183-10", "50", "WASHER"]);
    withheld["annotation"]["public"] = json!(false);
    let mut withheld_text = text("a", 14, "See TM 5-999.");
    withheld_text["annotation"]["public"] = json!(false);
    let a = vec![
        row("a", 0, ["1", "1", "MS27183-10", "4", "WASHER"]),
        row("a", 1, ["2", "1", "MS27183-10", "V", "WASHER,FLAT"]),
        row("a", 2, ["1", "2", "HW3-10", "2", "NUT"]),
        row("a", 3, ["2", "2", "HW3-10", "3", "NUT"]),
        // Twice in one figure, or once in a figure and once in the bulk items.
        row("a", 4, ["1", "3", "ONCE-1", "1", "BOLT"]),
        row("a", 6, ["1", "4", "ONCE-1", "1", "BOLT"]),
        row("a", 7, ["1", "5", "BULK-1", "1", "WIRE"]),
        row("a", 8, ["BULK", "1", "BULK-1", "V", "WIRE"]),
        withheld,
        text(
            "a",
            10,
            "This manual is TM 9-100-24P. Read TM 9-200-24P first.",
        ),
        text(
            "a",
            11,
            "TM 9-300-24P and TM 5-682 say more. So does TM 5-682.",
        ),
        text("a", 12, "Also in TM 5-682."),
        block("a", "toc-1", "toc_entry", 13, "TM 5-682"),
        withheld_text,
    ];
    let b = vec![
        row("b", 0, ["1", "1", "MS2718310", "6", "WASHER"]),
        text("b", 1, "Order 35C2-3-9-100-24P and TM 5-682."),
    ];
    let private = vec![
        row("c", 0, ["1", "1", "MS27183-10", "1", "WASHER"]),
        row("c", 1, ["1", "2", "ONCE-1", "1", "BOLT"]),
        text("c", 2, "See TM 5-682 and TM 5-777."),
    ];
    load(&app, "a", "9-100-24P", "public", a).await;
    load(&app, "b", "9-200-24P", "public", b).await;
    load(&app, "c", "9-300-24P", "private", private).await;
    app
}

fn list<'a>(value: &'a Value, field: &str) -> Vec<&'a str> {
    let items = value.as_array().unwrap().iter();
    items.map(|v| v[field].as_str().unwrap()).collect()
}

#[sqlx::test]
async fn lists_common_parts(pool: PgPool) {
    let app = library(pool).await;
    let common = get(&app, "/v1/connections/parts").await;
    assert_eq!(common["total"], 2);
    assert_eq!(
        list(&common["parts"], "part_number"),
        ["MS27183-10", "HW3-10"]
    );

    let washer = &common["parts"][0];
    assert_eq!(washer["description"], "WASHER,FLAT");
    assert_eq!(washer["nsns"], json!(["5310-00-809-4058"]));
    assert_eq!(washer["cagecs"], json!(["96906"]));
    for (field, n) in [
        ("manuals", 2),
        ("figures", 3),
        ("rows", 3),
        ("quantity", 10),
        ("rows_without_quantity", 1),
    ] {
        assert_eq!(washer[field], n, "{field}");
    }
    assert_eq!(
        list(&washer["places"], "block_id"),
        ["a/fig-1/parts/1", "a/fig-2/parts/1", "b/fig-1/parts/1"]
    );
    assert_eq!(
        washer["places"][0],
        json!({
            "manual_id": "a", "manual_title": "Title of a", "block_id": "a/fig-1/parts/1", "page": 7,
            "figure": "1", "figure_title": "Frame", "item": "1", "quantity": "4",
        })
    );

    let first = get(&app, "/v1/connections/parts?limit=1").await;
    assert_eq!(first["total"], 2);
    assert_eq!(first["parts"].as_array().unwrap().len(), 1);
}

#[sqlx::test]
async fn filters_common_parts(pool: PgPool) {
    let app = library(pool).await;
    // One manual's own count.
    let own = get(&app, "/v1/connections/parts?manual=a").await;
    assert_eq!(own["total"], 2);
    let mut parts = own["parts"].as_array().unwrap().iter();
    let washer = parts.find(|p| p["part_number"] == "MS27183-10").unwrap();
    assert_eq!(washer["figures"], 2);
    assert_eq!(
        get(&app, "/v1/connections/parts?manual=b").await["total"],
        0
    );

    // What manuals share, and what one of them shares.
    for uri in [
        "/v1/connections/parts?min_manuals=2",
        "/v1/connections/parts?min_manuals=2&manual=b",
    ] {
        let shared = get(&app, uri).await;
        assert_eq!(list(&shared["parts"], "part_number"), ["MS27183-10"]);
        assert_eq!(shared["parts"][0]["figures"], 3);
    }

    for uri in [
        "/v1/connections/parts?min_manuals=3",
        "/v1/connections/parts?min_manuals=2&manual=c",
        "/v1/connections/parts?manual=c",
    ] {
        assert_eq!(
            get(&app, uri).await,
            json!({ "total": 0, "parts": [] }),
            "{uri}"
        );
    }
}

#[sqlx::test]
async fn lists_cited_publications(pool: PgPool) {
    let app = library(pool).await;
    let cited = get(&app, "/v1/connections/publications").await;
    // The most cited first. A private manual is as good as missing, and what
    // it cites is not told.
    assert_eq!(
        list(&cited, "name"),
        [
            "TM 5-682",
            "TM 9-200-24P",
            "TM 9-300-24P",
            "TO 35C2-3-9-100-24P"
        ]
    );
    assert_eq!(cited[0]["manual"], Value::Null);
    assert_eq!(cited[0]["passages"], 3);
    assert_eq!(cited[0]["manuals"], 2);
    assert_eq!(
        list(&cited[0]["citations"], "block_id"),
        ["a/p-11", "a/p-12", "b/p-1"]
    );
    assert_eq!(cited[0]["citations"][0]["manual_title"], "Title of a");
    assert_eq!(cited[0]["citations"][0]["page"], 7);
    assert_eq!(
        cited[0]["citations"][1]["snippet"],
        json!([
            { "text": "Also in ", "hit": false },
            { "text": "TM 5-682", "hit": true },
            { "text": ".", "hit": false },
        ])
    );
    assert_eq!(
        cited[1]["manual"],
        json!({ "id": "b", "title": "Title of b" })
    );
    assert_eq!(cited[2]["manual"], Value::Null);
    assert_eq!(cited[3]["manual"]["id"], "a");

    let from_b = get(&app, "/v1/connections/publications?manual=b").await;
    assert_eq!(list(&from_b, "name"), ["TM 5-682", "TO 35C2-3-9-100-24P"]);
    let from_private = get(&app, "/v1/connections/publications?manual=c").await;
    assert_eq!(from_private, json!([]));
}
