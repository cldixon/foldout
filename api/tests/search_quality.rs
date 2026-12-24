//! Scores search on questions a technician might ask, against the real manuals.
//! See the ranking with: cargo test --test search_quality -- --nocapture

use std::{fs, path::Path};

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
const LIMIT: usize = 10;

async fn load(app: &Router, folder: &Path) {
    let read = |name| fs::read_to_string(folder.join(name)).unwrap();
    let parse = |text: &str| serde_json::from_str::<Value>(text).unwrap();
    let blocks: Vec<Value> = read("blocks.ndjson").lines().map(parse).collect();
    let bundle = json!({ "document": parse(&read("document.json")), "blocks": blocks });
    let request = Request::post("/v1/ingest")
        .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
        .body(Body::from(bundle.to_string()))
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

/// The results as manual:key, best first.
async fn search(app: &Router, question: &str) -> Vec<String> {
    let q: String = question
        .bytes()
        .map(|b| match b {
            b if b.is_ascii_alphanumeric() => char::from(b).to_string(),
            b => format!("%{b:02X}"),
        })
        .collect();
    let request = Request::get(format!("/v1/search?limit={LIMIT}&q={q}"))
        .body(Body::empty())
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let hits: Vec<Value> = serde_json::from_slice(&bytes).unwrap();
    hits.iter()
        .map(|hit| {
            let field = |name: &str| hit["annotation"][name].as_str().unwrap().to_owned();
            format!("{}:{}", field("document_id"), field("key"))
        })
        .collect()
}

fn answers(accepted: &str, found: &str) -> bool {
    accepted
        .split(' ')
        .any(|pattern| match pattern.strip_suffix('*') {
            Some(start) => found
                .split_once(start)
                .is_some_and(|(manual, _)| manual.starts_with("tm-")),
            None => found.ends_with(pattern),
        })
}

#[sqlx::test]
async fn answers_technicians(pool: PgPool) {
    let app = router(AppState::new(pool, Files::in_memory(), Some(TOKEN.into())));
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    for folder in fs::read_dir(root.join("../pipeline/bundles")).unwrap() {
        load(&app, &folder.unwrap().path()).await;
    }

    let questions = fs::read_to_string(root.join("tests/questions.tsv")).unwrap();
    let (mut asked, mut first, mut top_five, mut reciprocal) = (0, 0, 0, 0.0);
    for line in questions.lines().filter(|l| !l.starts_with('#')) {
        let (question, accepted) = line.split_once('\t').unwrap();
        let found = search(&app, question).await;
        let place = found
            .iter()
            .position(|f| answers(accepted, f))
            .map(|i| i + 1);
        asked += 1;
        first += usize::from(place == Some(1));
        top_five += usize::from(place.is_some_and(|p| p <= 5));
        reciprocal += place.map_or(0.0, |p| 1.0 / p as f64);
        let place = place.map_or("-".into(), |p| p.to_string());
        println!("{place:>2}  {question}  {:?}", &found[..found.len().min(3)]);
    }
    let mean = reciprocal / f64::from(asked);
    println!(
        "{asked} questions: {first} first, {top_five} in the top five, mean reciprocal rank {mean:.2}"
    );
    // Raise these when ranking gets better. A drop means that a change made it worse.
    assert!(first >= 55, "only {first} right answers came first");
    assert!(
        top_five >= 62,
        "only {top_five} right answers were in the top five"
    );
}
