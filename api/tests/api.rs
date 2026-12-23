//! Runs against a real Postgres. `sqlx::test` makes a new database for each
//! test, using DATABASE_URL.

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use foldout_api::{AppState, router};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;

const TOKEN: &str = "test-token";

fn app(pool: PgPool) -> Router {
    router(AppState::new(pool, Some(TOKEN.into())))
}

async fn send(app: &Router, request: Request<Body>) -> (StatusCode, Value) {
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

async fn get(app: &Router, uri: &str) -> (StatusCode, Value) {
    send(app, Request::get(uri).body(Body::empty()).unwrap()).await
}

async fn ingest(app: &Router, bundle: &Value) -> (StatusCode, Value) {
    let request = Request::post("/v1/ingest")
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
        .body(Body::from(bundle.to_string()))
        .unwrap();
    send(app, request).await
}

fn block(
    id: &str,
    kind: &str,
    parent: Option<&str>,
    order: i32,
    text: &str,
    links: Value,
) -> Value {
    json!({
        "annotation": {
            "id": id, "type": kind, "parent_id": parent, "order": order,
            "anchor": { "page": 29, "bbox": [0, 0, 10, 10] }, "links": links,
        },
        "content": { "block_id": id, "tenant_id": "open_library", "text": text },
    })
}

fn bundle(visibility: &str) -> Value {
    json!({
        "manual": { "id": "tm-1", "title": "Generator parts", "visibility": visibility,
                    "license": "public domain", "page_count": 162 },
        "blocks": [
            block("sec", "section", None, 0, "Battery cables", json!([])),
            block("fig", "figure", Some("sec"), 1, "Figure 3", json!([])),
            block("row1", "part_row", Some("sec"), 2, "CABLE, battery 88-21210",
                  json!([{ "type": "callout", "target": "fig" }])),
            block("row2", "part_row", Some("sec"), 3, "LUG, terminal MS25036-153",
                  json!([{ "type": "callout", "target": "nowhere" }])),
        ],
    })
}

#[sqlx::test]
async fn serves_what_was_ingested(pool: PgPool) {
    let app = app(pool);
    let (status, report) = ingest(&app, &bundle("public")).await;
    assert_eq!(status, StatusCode::OK, "{report}");
    assert_eq!(report["blocks"], 4);
    assert_eq!(report["dangling_links"], 1);

    // A second ingest replaces the first.
    assert_eq!(ingest(&app, &bundle("public")).await.0, StatusCode::OK);
    let (_, manuals) = get(&app, "/v1/manuals").await;
    assert_eq!(manuals[0]["block_count"], 4);

    let (_, rows) = get(&app, "/v1/manuals/tm-1/blocks?page=29&type=part_row").await;
    assert_eq!(rows.as_array().unwrap().len(), 2);

    let (_, figure) = get(&app, "/v1/blocks/fig").await;
    assert_eq!(figure["ancestors"][0]["annotation"]["id"], "sec");
    assert_eq!(figure["links"][0]["direction"], "in");
    assert_eq!(figure["links"][0]["block_id"], "row1");

    let (_, row) = get(&app, "/v1/blocks/row2").await;
    assert_eq!(row["links"][0]["block_id"], "nowhere");
    assert_eq!(row["links"][0]["annotation"], Value::Null);
}

#[sqlx::test]
async fn finds_part_numbers_with_or_without_dashes(pool: PgPool) {
    let app = app(pool);
    ingest(&app, &bundle("public")).await;
    for q in ["88-21210", "8821210", "ms25036-153", "MS25036153"] {
        let (_, hits) = get(&app, &format!("/v1/search?q={q}")).await;
        assert_eq!(hits[0]["matched"], "identifier", "{q}: {hits}");
        let (_, parts) = get(&app, &format!("/v1/parts/{q}")).await;
        assert_eq!(parts.as_array().unwrap().len(), 1, "{q}");
    }
    let (_, hits) = get(&app, "/v1/search?q=MS2503").await;
    assert_eq!(hits[0]["matched"], "identifier_prefix");
    let (_, hits) = get(&app, "/v1/search?q=battery%20cable").await;
    assert_eq!(hits.as_array().unwrap().len(), 2);
    assert!(
        hits[0]["snippet"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["hit"] == true)
    );
}

#[sqlx::test]
async fn hides_private_manuals(pool: PgPool) {
    let app = app(pool);
    assert_eq!(ingest(&app, &bundle("private")).await.0, StatusCode::OK);
    assert_eq!(get(&app, "/v1/manuals").await.1, json!([]));
    assert_eq!(get(&app, "/v1/search?q=battery").await.1, json!([]));
    assert_eq!(get(&app, "/v1/parts/88-21210").await.1, json!([]));
    for uri in [
        "/v1/manuals/tm-1",
        "/v1/manuals/tm-1/blocks",
        "/v1/blocks/row1",
    ] {
        assert_eq!(get(&app, uri).await.0, StatusCode::NOT_FOUND, "{uri}");
    }
}

#[sqlx::test]
async fn rejects_bad_ingests(pool: PgPool) {
    let app = app(pool.clone());
    let unsigned = Request::post("/v1/ingest")
        .body(Body::from(bundle("public").to_string()))
        .unwrap();
    assert_eq!(send(&app, unsigned).await.0, StatusCode::UNAUTHORIZED);

    let mut orphan = bundle("public");
    orphan["blocks"][1]["annotation"]["parent_id"] = json!("missing");
    assert_eq!(
        ingest(&app, &orphan).await.0,
        StatusCode::UNPROCESSABLE_ENTITY
    );

    let mut cycle = bundle("public");
    cycle["blocks"][0]["annotation"]["parent_id"] = json!("fig");
    assert_eq!(
        ingest(&app, &cycle).await.0,
        StatusCode::UNPROCESSABLE_ENTITY
    );

    // Without a configured token, nothing can be ingested.
    let closed = router(AppState::new(pool, None));
    assert_eq!(
        ingest(&closed, &bundle("public")).await.0,
        StatusCode::UNAUTHORIZED
    );
}

#[sqlx::test]
async fn stores_and_revalidates_assets(pool: PgPool) {
    let app = app(pool);
    ingest(&app, &bundle("public")).await;
    let uri = "/v1/manuals/tm-1/assets/pages/29.png";
    let put = Request::put(uri)
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
        .header(header::CONTENT_TYPE, "image/png")
        .body(Body::from("png bytes"))
        .unwrap();
    assert_eq!(send(&app, put).await.0, StatusCode::NO_CONTENT);

    let response = app
        .clone()
        .oneshot(Request::get(uri).body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(response.headers()[header::CONTENT_TYPE], "image/png");
    let etag = response.headers()[header::ETAG].clone();
    let cached = Request::get(uri)
        .header(header::IF_NONE_MATCH, etag)
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&app, cached).await.0, StatusCode::NOT_MODIFIED);
}
