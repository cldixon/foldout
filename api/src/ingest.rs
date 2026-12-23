//! Loads a manual that the offline pipeline has already parsed. A bundle
//! replaces every block of its manual in one transaction.

use std::collections::{HashMap, HashSet};

use axum::{Json, extract::State, http::HeaderMap};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::types::Json as SqlJson;

use crate::{AppState, OPEN_LIBRARY, error::ApiError, identifiers};

#[derive(Deserialize)]
pub struct Bundle {
    manual: Value,
    blocks: Vec<BlockRecord>,
}

#[derive(Deserialize)]
struct Manual {
    id: String,
    title: String,
    revision: Option<String>,
    visibility: String,
    license: String,
    source_url: Option<String>,
    page_count: Option<i32>,
}

#[derive(Deserialize)]
struct BlockRecord {
    annotation: Value,
    content: Option<Value>,
}

#[derive(Deserialize)]
struct Annotation {
    id: String,
    r#type: String,
    parent_id: Option<String>,
    order: i32,
    anchor: Option<Anchor>,
    #[serde(default)]
    links: Vec<Link>,
}

#[derive(Deserialize)]
struct Anchor {
    page: i32,
}

#[derive(Deserialize)]
struct Link {
    r#type: String,
    target: String,
}

#[derive(Deserialize)]
struct ContentKey {
    block_id: String,
    tenant_id: String,
}

#[derive(Serialize)]
pub struct Report {
    manual_id: String,
    blocks: usize,
    links: usize,
    /// Links whose target is not in the bundle. They are kept, not dropped.
    dangling_links: usize,
}

pub async fn ingest(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: axum::body::Bytes,
) -> Result<Json<Report>, ApiError> {
    state.authorize_ingest(&headers)?;
    let bundle: Bundle = serde_json::from_slice(&body).map_err(invalid("bundle"))?;
    let manual = Manual::deserialize(&bundle.manual).map_err(invalid("manual"))?;

    let mut parsed = Vec::with_capacity(bundle.blocks.len());
    let mut ids = HashSet::new();
    for (i, block) in bundle.blocks.iter().enumerate() {
        let annotation =
            Annotation::deserialize(&block.annotation).map_err(invalid(&format!("block {i}")))?;
        if !ids.insert(annotation.id.clone()) {
            return Err(ApiError::Invalid(format!(
                "block id {} is repeated",
                annotation.id
            )));
        }
        parsed.push(annotation);
    }
    check_tree(&parsed, &ids)?;

    let mut blocks = BlockColumns::default();
    let mut links = HashSet::new();
    let mut contents = ContentColumns::default();
    for (annotation, block) in parsed.iter().zip(&bundle.blocks) {
        blocks.push(annotation, &block.annotation);
        for link in &annotation.links {
            links.insert((
                annotation.id.clone(),
                link.r#type.clone(),
                link.target.clone(),
            ));
        }
        if let Some(content) = &block.content {
            let key = ContentKey::deserialize(content)
                .map_err(invalid(&format!("content of {}", annotation.id)))?;
            if key.block_id != annotation.id {
                return Err(ApiError::Invalid(format!(
                    "content of {} names block {}",
                    annotation.id, key.block_id
                )));
            }
            if manual.visibility == "public" && key.tenant_id != OPEN_LIBRARY {
                return Err(ApiError::Invalid(format!(
                    "{} is public, so its content must belong to {OPEN_LIBRARY}",
                    manual.id
                )));
            }
            contents.push(key, content);
        }
    }

    let report = Report {
        manual_id: manual.id.clone(),
        blocks: parsed.len(),
        links: links.len(),
        dangling_links: links
            .iter()
            .filter(|(_, _, target)| !ids.contains(target))
            .count(),
    };
    save(&state, &bundle.manual, &manual, blocks, links, contents).await?;
    tracing::info!(
        manual = report.manual_id,
        blocks = report.blocks,
        "ingested"
    );
    Ok(Json(report))
}

fn invalid(what: &str) -> impl FnOnce(serde_json::Error) -> ApiError {
    let what = what.to_owned();
    move |error| ApiError::Invalid(format!("{what}: {error}"))
}

/// Every parent must exist, and no block may be its own ancestor.
fn check_tree(blocks: &[Annotation], ids: &HashSet<String>) -> Result<(), ApiError> {
    let parents: HashMap<&str, &str> = blocks
        .iter()
        .filter_map(|b| Some((b.id.as_str(), b.parent_id.as_deref()?)))
        .collect();
    let mut rooted: HashSet<&str> = HashSet::new();
    for block in blocks {
        let mut path = HashSet::new();
        let mut at = block.id.as_str();
        while !rooted.contains(at) {
            if !path.insert(at) {
                return Err(ApiError::Invalid(format!("block {at} is its own ancestor")));
            }
            match parents.get(at) {
                Some(parent) if !ids.contains(*parent) => {
                    return Err(ApiError::Invalid(format!(
                        "parent {parent} of {at} is missing"
                    )));
                }
                Some(parent) => at = parent,
                None => break,
            }
        }
        rooted.extend(path);
    }
    Ok(())
}

#[derive(Default)]
struct BlockColumns {
    ids: Vec<String>,
    parents: Vec<Option<String>>,
    types: Vec<String>,
    orders: Vec<i32>,
    pages: Vec<Option<i32>>,
    annotations: Vec<SqlJson<Value>>,
}

impl BlockColumns {
    fn push(&mut self, block: &Annotation, raw: &Value) {
        self.ids.push(block.id.clone());
        self.parents.push(block.parent_id.clone());
        self.types.push(block.r#type.clone());
        self.orders.push(block.order);
        self.pages.push(block.anchor.as_ref().map(|a| a.page));
        self.annotations.push(SqlJson(raw.clone()));
    }
}

#[derive(Default)]
struct ContentColumns {
    ids: Vec<String>,
    tenants: Vec<String>,
    contents: Vec<SqlJson<Value>>,
    search_texts: Vec<String>,
    identifier_ids: Vec<String>,
    identifier_tenants: Vec<String>,
    identifiers: Vec<String>,
}

impl ContentColumns {
    fn push(&mut self, key: ContentKey, raw: &Value) {
        let search_text = search_text(raw);
        for identifier in identifiers::extract(&search_text) {
            self.identifier_ids.push(key.block_id.clone());
            self.identifier_tenants.push(key.tenant_id.clone());
            self.identifiers.push(identifier);
        }
        self.ids.push(key.block_id);
        self.tenants.push(key.tenant_id);
        self.contents.push(SqlJson(raw.clone()));
        self.search_texts.push(search_text);
    }
}

/// Joins every string in a content record, except the keys that locate it.
fn search_text(content: &Value) -> String {
    fn collect<'a>(value: &'a Value, out: &mut Vec<&'a str>) {
        match value {
            Value::String(s) => out.push(s),
            Value::Array(items) => items.iter().for_each(|v| collect(v, out)),
            Value::Object(map) => map
                .iter()
                .filter(|(k, _)| !matches!(k.as_str(), "block_id" | "tenant_id"))
                .for_each(|(_, v)| collect(v, out)),
            _ => {}
        }
    }
    let mut parts = Vec::new();
    collect(content, &mut parts);
    parts.join(" ")
}

async fn save(
    state: &AppState,
    raw: &Value,
    manual: &Manual,
    blocks: BlockColumns,
    links: HashSet<(String, String, String)>,
    contents: ContentColumns,
) -> Result<(), ApiError> {
    let mut tx = state.pool.begin().await?;

    // The upsert locks the manual's row, so two ingests of it run in turn. The
    // row is kept because its assets are uploaded separately.
    sqlx::query(
        "INSERT INTO manuals (id, title, revision, visibility, license, source_url, page_count, record)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
             title = excluded.title, revision = excluded.revision,
             visibility = excluded.visibility, license = excluded.license,
             source_url = excluded.source_url, page_count = excluded.page_count,
             record = excluded.record, ingested_at = now()",
    )
    .bind(&manual.id)
    .bind(&manual.title)
    .bind(&manual.revision)
    .bind(&manual.visibility)
    .bind(&manual.license)
    .bind(&manual.source_url)
    .bind(manual.page_count)
    .bind(SqlJson(raw))
    .execute(&mut *tx)
    .await
    .map_err(constraint)?;

    sqlx::query("DELETE FROM blocks WHERE manual_id = $1")
        .bind(&manual.id)
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "INSERT INTO blocks (manual_id, id, parent_id, type, ord, page, annotation)
         SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::int[], $6::int[], $7::jsonb[])",
    )
    .bind(&manual.id)
    .bind(blocks.ids)
    .bind(blocks.parents)
    .bind(blocks.types)
    .bind(blocks.orders)
    .bind(blocks.pages)
    .bind(blocks.annotations)
    .execute(&mut *tx)
    .await
    .map_err(constraint)?;

    let (mut from, mut types, mut targets) = (Vec::new(), Vec::new(), Vec::new());
    for (id, r#type, target) in links {
        from.push(id);
        types.push(r#type);
        targets.push(target);
    }
    sqlx::query(
        "INSERT INTO block_links (block_id, type, target)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[])",
    )
    .bind(from)
    .bind(types)
    .bind(targets)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO block_contents (block_id, tenant_id, content, search_text)
         SELECT * FROM unnest($1::text[], $2::text[], $3::jsonb[], $4::text[])",
    )
    .bind(contents.ids)
    .bind(contents.tenants)
    .bind(contents.contents)
    .bind(contents.search_texts)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO identifiers (block_id, tenant_id, normalized)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[])",
    )
    .bind(contents.identifier_ids)
    .bind(contents.identifier_tenants)
    .bind(contents.identifiers)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(())
}

/// A broken constraint here means bad input, such as a block id that another
/// manual already uses.
fn constraint(error: sqlx::Error) -> ApiError {
    match error.as_database_error() {
        Some(db) if db.is_unique_violation() || db.is_check_violation() => {
            ApiError::Invalid(db.message().to_owned())
        }
        _ => ApiError::Database(error),
    }
}
