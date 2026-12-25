//! Runs against a real Postgres. `sqlx::test` makes a new database for each
//! test, using DATABASE_URL.

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use foldout_api::{AppState, Files, router, update_index};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;

const TOKEN: &str = "test-token";

fn app(pool: PgPool) -> Router {
    router(AppState::new(pool, Files::in_memory(), Some(TOKEN.into())))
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

fn block(id: &str, key: &str, kind: &str, parent: Option<&str>, order: i32, text: &str) -> Value {
    json!({
        "annotation": {
            "block_id": id, "document_id": "tm-1", "key": key, "type": kind, "parent_id": parent,
            "order": order, "anchor": { "page": 29, "bbox": [0, order, 10, 10] }, "links": [],
            "data": {}, "public": true,
        },
        "content": { "block_id": id, "tenant_id": "open_library", "text": text },
    })
}

fn bundle(visibility: &str) -> Value {
    let mut blocks = vec![
        block("sec", "group-01", "section", None, 0, "Battery cables"),
        block("fig", "fig-3", "figure", Some("sec"), 0, "Figure 3"),
        block(
            "sheet",
            "fig-3/sheet-1",
            "figure_sheet",
            Some("fig"),
            0,
            "Sheet 1",
        ),
        block(
            "call",
            "fig-3/sheet-1/callout-1",
            "callout",
            Some("sheet"),
            0,
            "1",
        ),
        block(
            "list",
            "fig-3/parts",
            "parts_list",
            Some("sec"),
            1,
            "FIGURE 3",
        ),
        block(
            "row1",
            "fig-3/parts/1",
            "part_row",
            Some("list"),
            0,
            "1 88-21210 CABLE, battery",
        ),
        block(
            "row2",
            "fig-3/parts/2",
            "part_row",
            Some("list"),
            1,
            "2 MS25036-153 LUG, terminal",
        ),
    ];
    blocks[2]["annotation"]["data"] = json!({ "image": "figures/3.svg" });
    blocks[3]["annotation"]["links"] = json!([{ "type": "callout", "target": "row1" }]);
    blocks[5]["annotation"]["data"] =
        json!({ "part_number": "88-21210", "nsns": ["6150-01-414-9801"] });
    blocks[6]["annotation"]["data"] = json!({ "part_number": "MS25036-153", "nsns": [] });
    blocks[6]["annotation"]["links"] =
        json!([{ "type": "made_from", "target": null, "ref": "item 9" }]);
    json!({
        "document": {
            "document_id": "tm-1", "title": "Generator parts", "short_title": "Parts", "revision": "2000-08-15",
            "source": { "visibility": visibility, "page_count": 162 },
            "pages": [
                { "page": 29, "image": "pages/29.png", "public": true },
                { "page": 30, "image": "pages/30.png", "public": false },
            ],
        },
        "blocks": blocks,
    })
}

#[sqlx::test]
async fn serves_what_was_ingested(pool: PgPool) {
    let app = app(pool);
    let (status, report) = ingest(&app, &bundle("public")).await;
    assert_eq!(status, StatusCode::OK, "{report}");
    assert_eq!(report["blocks"], 7);
    assert_eq!(report["unmatched_links"], 1);

    // A second ingest replaces the first.
    assert_eq!(ingest(&app, &bundle("public")).await.0, StatusCode::OK);
    let (_, manuals) = get(&app, "/v1/manuals").await;
    assert_eq!(manuals.as_array().unwrap().len(), 1);

    let (_, rows) = get(&app, "/v1/manuals/tm-1/blocks?page=29&type=part_row").await;
    assert_eq!(rows.as_array().unwrap().len(), 2);

    let (_, row) = get(&app, "/v1/blocks/row1").await;
    assert_eq!(row["ancestors"][0]["annotation"]["block_id"], "sec");
    assert_eq!(row["ancestors"][1]["annotation"]["block_id"], "list");
    assert_eq!(row["links"][0]["direction"], "in");
    assert_eq!(row["links"][0]["annotation"]["block_id"], "call");

    let (_, row) = get(&app, "/v1/blocks/row2").await;
    assert_eq!(row["links"][0]["ref"], "item 9");
    assert_eq!(row["links"][0]["annotation"], Value::Null);

    let (_, sheet) = get(&app, "/v1/manuals/tm-1/figures/3/sheets/1").await;
    assert_eq!(
        sheet["callouts"][0]["annotation"]["links"][0]["target"],
        "row1"
    );
    assert_eq!(sheet["part_rows"].as_array().unwrap().len(), 2);
    let missing = get(&app, "/v1/manuals/tm-1/figures/3/sheets/2").await;
    assert_eq!(missing.0, StatusCode::NOT_FOUND);
}

#[sqlx::test]
async fn hides_withheld_blocks(pool: PgPool) {
    let app = app(pool);
    let mut withheld = bundle("public");
    withheld["blocks"][5]["annotation"]["public"] = json!(false);
    ingest(&app, &withheld).await;
    assert_eq!(get(&app, "/v1/blocks/row1").await.0, StatusCode::NOT_FOUND);
    assert_eq!(get(&app, "/v1/parts/88-21210").await.1, json!([]));
    assert_eq!(get(&app, "/v1/search?q=88-21210").await.1, json!([]));
    let (_, list) = get(&app, "/v1/blocks/list").await;
    assert_eq!(list["children"].as_array().unwrap().len(), 1);
    let (_, callout) = get(&app, "/v1/blocks/call").await;
    assert_eq!(callout["links"], json!([]));
}

#[sqlx::test]
async fn finds_part_numbers_with_or_without_dashes(pool: PgPool) {
    let app = app(pool);
    ingest(&app, &bundle("public")).await;
    for q in [
        "88-21210",
        "8821210",
        "ms25036-153",
        "MS25036153",
        "6150-01-414-9801",
    ] {
        let (_, hits) = get(&app, &format!("/v1/search?q={q}")).await;
        assert_eq!(hits[0]["matched"], "identifier", "{q}: {hits}");
        let (_, parts) = get(&app, &format!("/v1/parts/{q}")).await;
        assert_eq!(parts.as_array().unwrap().len(), 1, "{q}");
    }
    // Part of a number is not that part.
    assert_eq!(get(&app, "/v1/parts/21210").await.1, json!([]));
    let (_, hits) = get(&app, "/v1/search?q=MS2503").await;
    assert_eq!(hits[0]["matched"], "identifier_prefix");
    assert_eq!(hits[0]["manual_title"], "Parts");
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

/// The site counts a part the same way in a result as on the part's own page.
#[sqlx::test]
async fn says_how_often_a_part_is_listed(pool: PgPool) {
    let app = app(pool);
    let mut bundle = bundle("public");
    let blocks = bundle["blocks"].as_array_mut().unwrap();
    blocks[6]["annotation"]["data"]["usable_on"] = json!(["LTW"]);
    let mut entry = block("entry", "index/1", "index_entry", None, 9, "88-21210 3-1");
    entry["annotation"]["data"] = json!({ "part_number": "88-21210" });
    blocks.push(entry);
    ingest(&app, &bundle).await;

    let (_, hits) = get(&app, "/v1/search?q=8821210").await;
    let types = |t: &str| {
        hits.as_array()
            .unwrap()
            .iter()
            .any(|h| h["annotation"]["type"] == t)
    };
    assert!(types("part_row") && types("index_entry"), "{hits}");
    let (_, rows) = get(&app, "/v1/parts/88-21210").await;
    assert_eq!(hits[0]["listed"]["times"], rows.as_array().unwrap().len());
    // A row without codes fits every model.
    assert_eq!(hits[0]["listed"]["usable_on"], Value::Null);

    let (_, hits) = get(&app, "/v1/search?q=MS25036-153").await;
    let codes = json!([{ "manual": "tm-1", "code": "LTW" }]);
    assert_eq!(hits[0]["listed"]["usable_on"], codes);
}

#[sqlx::test]
async fn offers_numbers_one_slip_away(pool: PgPool) {
    let app = app(pool);
    ingest(&app, &bundle("public")).await;
    for (asked, close) in [
        ("88%2021211", vec!["88-21210"]),
        ("6150-01-414-9810", vec!["6150-01-414-9801"]),
        ("6150-01-414-1089", vec![]),
        ("6150-01-414-8901", vec!["6150-01-414-9801"]),
        ("88-21210", vec![]),
        ("8821", vec![]),
    ] {
        let (status, found) = get(&app, &format!("/v1/parts/{asked}/close")).await;
        assert_eq!(status, StatusCode::OK);
        let numbers = found
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p["number"].as_str().unwrap());
        assert_eq!(numbers.collect::<Vec<_>>(), close, "{asked}");
    }
    let (_, other) = get(&app, "/v1/parts/8821211/close?manual=tm-2").await;
    assert_eq!(other, json!([]));
}

#[sqlx::test]
async fn ranks_questions(pool: PgPool) {
    let app = app(pool.clone());
    let mut manual = bundle("public");
    manual["blocks"].as_array_mut().unwrap().push(block(
        "oil",
        "3-1",
        "paragraph",
        None,
        3,
        "Check the oil level every day.",
    ));
    ingest(&app, &manual).await;
    let found = async |q: &str| -> Vec<String> {
        let (_, hits) = get(&app, &format!("/v1/search?q={q}")).await;
        let hits = hits.as_array().unwrap().iter();
        hits.map(|h| h["annotation"]["block_id"].as_str().unwrap().to_owned())
            .collect()
    };
    // Not every word has to match, and a part number can be inside a question.
    assert_eq!(found("how%20do%20I%20check%20engine%20oil").await, ["oil"]);
    assert_eq!(found("where%20is%20part%208821210%20used").await[0], "row1");
    // Another part with the same first digits is not an answer.
    assert!(found("88-99999").await.is_empty());
    // Phrases must be there, and words after a minus must not.
    assert!(found("%22level%20oil%22").await.is_empty());
    assert_eq!(found("%22oil%20level%22%20battery").await, ["oil"]);
    assert_eq!(found("battery%20-cable").await, [""; 0]);
    assert_eq!(found("%22the%22%20oil").await, ["oil"]);

    // An index that an older version built is replaced as the API starts.
    for change in [
        "DELETE FROM search_terms",
        "UPDATE manuals SET index_version = 0",
    ] {
        sqlx::query(change).execute(&pool).await.unwrap();
    }
    assert!(found("oil").await.is_empty());
    update_index(&pool).await.unwrap();
    assert_eq!(found("oil").await, ["oil"]);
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
    cycle["blocks"][0]["annotation"]["parent_id"] = json!("list");
    assert_eq!(
        ingest(&app, &cycle).await.0,
        StatusCode::UNPROCESSABLE_ENTITY
    );

    // Without a configured token, nothing can be ingested.
    let closed = router(AppState::new(pool, Files::in_memory(), None));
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
    let put = |uri: &str| {
        Request::put(uri)
            .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
            .header(header::CONTENT_TYPE, "image/png")
            .body(Body::from("png bytes"))
            .unwrap()
    };
    assert_eq!(send(&app, put(uri)).await.0, StatusCode::NO_CONTENT);
    let withheld = put("/v1/manuals/tm-1/assets/pages/30.png");
    assert_eq!(send(&app, withheld).await.0, StatusCode::NOT_FOUND);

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

    // An image that the manual no longer offers is removed.
    let mut withheld = bundle("public");
    withheld["document"]["pages"][0]["public"] = json!(false);
    ingest(&app, &withheld).await;
    assert_eq!(get(&app, uri).await.0, StatusCode::NOT_FOUND);
}

fn put(uri: &str, kind: &str, body: &'static str) -> Request<Body> {
    Request::put(uri)
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
        .header(header::CONTENT_TYPE, kind)
        .body(Body::from(body))
        .unwrap()
}

/// The keys in one of the manual's folders.
async fn stored(files: &Files, folder: &str) -> Vec<String> {
    let mut keys = files.keys().await.unwrap();
    keys.retain(|key| key.starts_with(&format!("manuals/tm-1/{folder}/")));
    keys
}

#[sqlx::test]
async fn keeps_only_the_files_in_use(pool: PgPool) {
    let files = Files::in_memory();
    let app = router(AppState::new(pool, files.clone(), Some(TOKEN.into())));
    let uri = "/v1/manuals/tm-1/assets/pages/29.png";
    ingest(&app, &bundle("public")).await;
    send(&app, put(uri, "image/png", "first")).await;
    let first = stored(&files, "assets").await;
    assert_eq!(first.len(), 1);
    assert_eq!(stored(&files, "bundle").await.len(), 1);

    // The same bundle and file again change nothing.
    ingest(&app, &bundle("public")).await;
    send(&app, put(uri, "image/png", "first")).await;
    assert_eq!(stored(&files, "assets").await, first);
    assert_eq!(stored(&files, "bundle").await.len(), 1);

    send(&app, put(uri, "image/png", "second")).await;
    let second = stored(&files, "assets").await;
    assert_eq!(second.len(), 1);
    assert_ne!(second, first);

    // A page that is withheld later leaves the store too.
    let mut withheld = bundle("public");
    withheld["document"]["pages"][0]["public"] = json!(false);
    ingest(&app, &withheld).await;
    assert!(stored(&files, "assets").await.is_empty());
    assert_eq!(stored(&files, "bundle").await.len(), 1);
}

#[sqlx::test]
async fn keeps_the_original_pdf_but_never_serves_it(pool: PgPool) {
    let files = Files::in_memory();
    let app = router(AppState::new(pool, files.clone(), Some(TOKEN.into())));
    let mut manual = bundle("public");
    // The hash of "%PDF original".
    manual["document"]["source"]["sha256"] =
        json!("83c00fb2636ab7323daef872ba0c786f57e833b44361abde31befa08d623829d");
    ingest(&app, &manual).await;

    let uri = "/v1/manuals/tm-1/source";
    let open = Request::put(uri).body(Body::from("%PDF original")).unwrap();
    assert_eq!(send(&app, open).await.0, StatusCode::UNAUTHORIZED);
    let other = put(uri, "application/pdf", "%PDF other");
    assert_eq!(send(&app, other).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let original = put(uri, "application/pdf", "%PDF original");
    assert_eq!(send(&app, original).await.0, StatusCode::NO_CONTENT);

    let keys = stored(&files, "source").await;
    assert_eq!(keys.len(), 1);
    assert_eq!(get(&app, uri).await.0, StatusCode::METHOD_NOT_ALLOWED);
    let name = keys[0].rsplit('/').next().unwrap();
    for path in ["original.pdf", name, &keys[0]] {
        let uri = format!("/v1/manuals/tm-1/assets/{path}");
        assert_eq!(get(&app, &uri).await.0, StatusCode::NOT_FOUND);
    }

    // It stays when the same revision is loaded again, and goes when
    // another one replaces it.
    ingest(&app, &manual).await;
    assert_eq!(stored(&files, "source").await, keys);
    manual["document"]["source"]["sha256"] = json!("another");
    ingest(&app, &manual).await;
    assert!(stored(&files, "source").await.is_empty());
}

#[sqlx::test]
async fn gives_a_block_the_warnings_before_it(pool: PgPool) {
    let app = app(pool);
    let mut manual = bundle("public");
    manual["blocks"] = json!([
        block("proc", "3-1", "section", None, 0, "Diesel engine"),
        block(
            "before",
            "3-1/a",
            "paragraph",
            Some("proc"),
            0,
            "a. Inspect."
        ),
        block(
            "warn",
            "3-1/warning",
            "notice",
            Some("proc"),
            1,
            "WARNING! Lock out the engine."
        ),
        block(
            "step",
            "3-1/b",
            "paragraph",
            Some("proc"),
            2,
            "b. Remove the cover."
        ),
        block(
            "sub",
            "3-1/b/1",
            "paragraph",
            Some("step"),
            0,
            "(1) Loosen the bolts."
        ),
    ]);
    ingest(&app, &manual).await;
    for (id, notices) in [("before", 0), ("step", 1), ("sub", 1)] {
        let (_, block) = get(&app, &format!("/v1/blocks/{id}")).await;
        assert_eq!(block["notices"].as_array().unwrap().len(), notices, "{id}");
    }
}

type Change = fn(&mut Value);

/// Everything about a bundle that the API must refuse, so that a bad parse
/// never replaces a good one.
#[sqlx::test]
async fn refuses_a_bad_bundle_and_keeps_the_last_one(pool: PgPool) {
    let app = app(pool);
    ingest(&app, &bundle("public")).await;
    let changes: [(&str, Change); 7] = [
        ("repeated", |b| {
            b["blocks"][6]["annotation"]["block_id"] = json!("row1")
        }),
        ("another document", |b| {
            b["blocks"][0]["annotation"]["document_id"] = json!("tm-2");
        }),
        ("names block", |b| {
            b["blocks"][0]["content"]["block_id"] = json!("fig");
        }),
        // Someone else's copy must not get into the open library.
        ("must belong to", |b| {
            b["blocks"][0]["content"]["tenant_id"] = json!("acme");
        }),
        ("blocks_manual_key", |b| {
            b["blocks"][1]["annotation"]["key"] = json!("group-01");
        }),
        ("visibility", |b| {
            b["document"]["source"]["visibility"] = json!("secret");
        }),
        ("block 3", |b| {
            b["blocks"][3]["annotation"]["anchor"] = json!({});
        }),
    ];
    for (reason, change) in changes {
        let mut bad = bundle("public");
        change(&mut bad);
        let (status, answer) = ingest(&app, &bad).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{reason}");
        let error = answer["error"].as_str().unwrap();
        assert!(error.contains(reason), "{error} does not say {reason}");
    }
    let (_, blocks) = get(&app, "/v1/manuals/tm-1/blocks").await;
    assert_eq!(blocks.as_array().unwrap().len(), 7);
}

#[sqlx::test]
async fn keeps_manuals_apart(pool: PgPool) {
    let app = app(pool);
    ingest(&app, &bundle("public")).await;

    // A block id belongs to one manual.
    let mut other = bundle("public");
    other["document"]["document_id"] = json!("tm-2");
    for block in other["blocks"].as_array_mut().unwrap() {
        block["annotation"]["document_id"] = json!("tm-2");
    }
    assert_eq!(
        ingest(&app, &other).await.0,
        StatusCode::UNPROCESSABLE_ENTITY
    );

    let copy = other.to_string();
    let copy = ["sec", "fig", "sheet", "call", "list", "row1", "row2"]
        .iter()
        .fold(copy, |text, id| {
            text.replace(&format!("\"{id}\""), &format!("\"{id}-2\""))
        });
    let copy: Value = serde_json::from_str(&copy).unwrap();
    assert_eq!(ingest(&app, &copy).await.0, StatusCode::OK);

    let count = async |uri: &str| get(&app, uri).await.1.as_array().unwrap().len();
    assert_eq!(count("/v1/parts/88-21210").await, 2);
    assert_eq!(count("/v1/search?q=88-21210").await, 2);
    let (_, hits) = get(&app, "/v1/search?q=88-21210&manual=tm-2").await;
    assert_eq!(hits.as_array().unwrap().len(), 1);
    assert_eq!(hits[0]["annotation"]["block_id"], "row1-2");

    // Loading one again leaves the other as it was, and withdrawing it hides only it.
    ingest(&app, &bundle("private")).await;
    assert_eq!(count("/v1/manuals").await, 1);
    assert_eq!(count("/v1/search?q=battery%20cable").await, 2);
    assert_eq!(count("/v1/manuals/tm-2/blocks").await, 7);
}

#[sqlx::test]
async fn lists_blocks_in_batches_that_fit_together(pool: PgPool) {
    let app = app(pool);
    let mut manual = bundle("public");
    manual["blocks"][4]["annotation"]["continued"] =
        json!([{ "page": 30, "bbox": [0, 0, 10, 10] }]);
    ingest(&app, &manual).await;
    let ids = async |query: &str| -> Vec<String> {
        let (status, blocks) = get(&app, &format!("/v1/manuals/tm-1/blocks?{query}")).await;
        assert_eq!(status, StatusCode::OK, "{query}");
        let blocks = blocks.as_array().unwrap().iter();
        blocks
            .map(|b| b["annotation"]["block_id"].as_str().unwrap().to_owned())
            .collect()
    };
    let all = ids("").await;
    let mut batches = Vec::new();
    for offset in [0, 3, 6] {
        batches.extend(ids(&format!("offset={offset}&limit=3")).await);
    }
    assert_eq!(batches, all);
    assert!(ids("offset=7").await.is_empty());
    // Limits that make no sense are brought into range.
    assert_eq!(ids("limit=0&offset=-5").await, ["sec"]);
    assert_eq!(ids("key=fig-3/parts/2").await, ["row2"]);
    // A list that runs onto page 30 is on that page too.
    assert_eq!(ids("page=30").await, ["list"]);
}

#[sqlx::test]
async fn guards_uploads_and_images(pool: PgPool) {
    let app = app(pool);
    ingest(&app, &bundle("public")).await;
    let uri = "/v1/manuals/tm-1/assets/figures/3.svg";
    let put = async |token: &str, kind: &str| {
        let request = Request::put(uri)
            .header(header::AUTHORIZATION, token)
            .header(header::CONTENT_TYPE, kind)
            .body(Body::from("<svg/>"))
            .unwrap();
        send(&app, request).await.0
    };
    let right = format!("Bearer {TOKEN}");
    for wrong in ["Bearer wrong", "Bearer ", TOKEN, "Basic test-token"] {
        assert_eq!(
            put(wrong, "image/svg+xml").await,
            StatusCode::UNAUTHORIZED,
            "{wrong}"
        );
    }
    assert_eq!(
        put(&right, "text/html").await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(get(&app, uri).await.0, StatusCode::NOT_FOUND);
    assert_eq!(put(&right, "image/svg+xml").await, StatusCode::NO_CONTENT);

    // An SVG can hold scripts, which must not run when it is opened on its own.
    let request = Request::get(uri).body(Body::empty()).unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let policy = response.headers()[header::CONTENT_SECURITY_POLICY]
        .to_str()
        .unwrap();
    assert!(policy.contains("sandbox") && policy.contains("default-src 'none'"));
    assert_eq!(
        response.headers()[header::X_CONTENT_TYPE_OPTIONS],
        "nosniff"
    );

    // The files of a manual that is withdrawn go with it.
    ingest(&app, &bundle("private")).await;
    assert_eq!(get(&app, uri).await.0, StatusCode::NOT_FOUND);
}

#[sqlx::test]
async fn survives_odd_searches(pool: PgPool) {
    let app = app(pool);
    ingest(&app, &bundle("public")).await;
    for q in [
        "",
        "%20",
        "%22",
        "%22%22",
        "-",
        "-battery",
        "%25",
        "_",
        "%5C",
        "%27%3B--",
        "%F0%9F%94%A7",
        "the",
        "%22battery",
        "a%20%26%20%7C%20!%20(",
    ] {
        let (status, hits) = get(&app, &format!("/v1/search?q={q}")).await;
        assert_eq!(status, StatusCode::OK, "{q}");
        assert!(hits.is_array(), "{q}");
    }
    let long = "battery%20cable%20".repeat(300);
    let (status, hits) = get(&app, &format!("/v1/search?q={long}&limit=1")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(hits.as_array().unwrap().len(), 1);
    // Only a missing query is the caller's mistake.
    assert_eq!(get(&app, "/v1/search").await.0, StatusCode::BAD_REQUEST);
    assert_eq!(get(&app, "/healthz").await.1["status"], "ok");
}
