//! Loads a manual that the offline pipeline has already parsed. A bundle
//! replaces every block of its manual in one transaction.

use std::collections::{BTreeSet, HashMap, HashSet};

use axum::{Json, body::Bytes, extract::State, http::HeaderMap};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::types::Json as SqlJson;

use crate::{
    AppState, OPEN_LIBRARY, assets::SAVE_FILE, error::ApiError, files, identifiers, index,
};

/// The parts of a bundle folder, as /schema describes them, in one body.
#[derive(Deserialize)]
pub struct Bundle {
    /// document.json
    document: Value,
    /// The lines of blocks.ndjson
    blocks: Vec<BlockRecord>,
}

#[derive(Deserialize)]
struct Document {
    document_id: String,
    revision: String,
    title: String,
    source: Source,
    pages: Vec<Page>,
}

#[derive(Deserialize)]
struct Source {
    visibility: String,
    page_count: i32,
    sha256: Option<String>,
}

#[derive(Deserialize)]
struct Page {
    image: Option<String>,
    public: bool,
}

#[derive(Deserialize)]
struct BlockRecord {
    annotation: Value,
    content: Value,
}

#[derive(Deserialize)]
struct Annotation {
    block_id: String,
    document_id: String,
    key: String,
    r#type: String,
    parent_id: Option<String>,
    order: i32,
    anchor: Anchor,
    links: Vec<Link>,
    data: Facts,
    public: bool,
}

#[derive(Deserialize)]
struct Anchor {
    page: i32,
}

#[derive(Deserialize)]
struct Link {
    r#type: String,
    target: Option<String>,
    r#ref: Option<String>,
}

/// The facts that are indexed. Each block type has others.
#[derive(Deserialize)]
struct Facts {
    image: Option<String>,
    part_number: Option<String>,
    nsn: Option<String>,
    #[serde(default)]
    nsns: Vec<String>,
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
    /// Links that lead nowhere. They are kept, so that the site can show them.
    unmatched_links: usize,
}

pub async fn ingest(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Report>, ApiError> {
    state.authorize_ingest(&headers)?;
    let bundle: Bundle = serde_json::from_slice(&body).map_err(invalid("bundle"))?;
    let document = Document::deserialize(&bundle.document).map_err(invalid("document"))?;

    let mut parsed = Vec::with_capacity(bundle.blocks.len());
    let mut ids = HashSet::new();
    for (i, block) in bundle.blocks.iter().enumerate() {
        let annotation =
            Annotation::deserialize(&block.annotation).map_err(invalid(&format!("block {i}")))?;
        let id = &annotation.block_id;
        if annotation.document_id != document.document_id {
            return Err(ApiError::Invalid(format!(
                "block {id} is from another document"
            )));
        }
        if !ids.insert(id.clone()) {
            return Err(ApiError::Invalid(format!("block id {id} is repeated")));
        }
        parsed.push(annotation);
    }
    check_tree(&parsed, &ids)?;

    let mut rows = Rows::default();
    for (annotation, block) in parsed.iter().zip(&bundle.blocks) {
        let id = &annotation.block_id;
        let key = ContentKey::deserialize(&block.content)
            .map_err(invalid(&format!("content of {id}")))?;
        if key.block_id != *id {
            return Err(ApiError::Invalid(format!(
                "content of {id} names block {}",
                key.block_id
            )));
        }
        if document.source.visibility == "public" && key.tenant_id != OPEN_LIBRARY {
            return Err(ApiError::Invalid(format!(
                "{} is public, so its content must belong to {OPEN_LIBRARY}",
                document.document_id
            )));
        }
        rows.blocks.push(annotation, &block.annotation);
        rows.links.push(annotation);
        rows.contents.push(key, &annotation.data, &block.content);
    }

    let page_images = document
        .pages
        .iter()
        .filter(|p| p.public)
        .filter_map(|p| p.image.clone());
    let block_images = parsed
        .iter()
        .filter(|b| b.public)
        .filter_map(|b| b.data.image.clone());
    let asset_paths: Vec<String> = page_images.chain(block_images).collect();

    let report = Report {
        manual_id: document.document_id.clone(),
        blocks: parsed.len(),
        links: rows.links.targets.len(),
        unmatched_links: rows
            .links
            .targets
            .iter()
            .filter(|t| t.as_ref().is_none_or(|t| !ids.contains(t)))
            .count(),
    };
    save(&state, body, &bundle.document, &document, asset_paths, rows).await?;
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
        .filter_map(|b| Some((b.block_id.as_str(), b.parent_id.as_deref()?)))
        .collect();
    let mut rooted: HashSet<&str> = HashSet::new();
    for block in blocks {
        let mut path = HashSet::new();
        let mut at = block.block_id.as_str();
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
struct Rows {
    blocks: BlockColumns,
    links: LinkColumns,
    contents: ContentColumns,
}

#[derive(Default)]
struct BlockColumns {
    ids: Vec<String>,
    keys: Vec<String>,
    parents: Vec<Option<String>>,
    types: Vec<String>,
    orders: Vec<i32>,
    pages: Vec<i32>,
    public: Vec<bool>,
    annotations: Vec<SqlJson<Value>>,
}

impl BlockColumns {
    fn push(&mut self, block: &Annotation, raw: &Value) {
        self.ids.push(block.block_id.clone());
        self.keys.push(block.key.clone());
        self.parents.push(block.parent_id.clone());
        self.types.push(block.r#type.clone());
        self.orders.push(block.order);
        self.pages.push(block.anchor.page);
        self.public.push(block.public);
        self.annotations.push(SqlJson(raw.clone()));
    }
}

#[derive(Default)]
struct LinkColumns {
    ids: Vec<String>,
    orders: Vec<i32>,
    types: Vec<String>,
    targets: Vec<Option<String>>,
    refs: Vec<Option<String>>,
}

impl LinkColumns {
    fn push(&mut self, block: &Annotation) {
        for (order, link) in (0..).zip(&block.links) {
            self.ids.push(block.block_id.clone());
            self.orders.push(order);
            self.types.push(link.r#type.clone());
            self.targets.push(link.target.clone());
            self.refs.push(link.r#ref.clone());
        }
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
    identifier_kinds: Vec<&'static str>,
    identifiers: Vec<String>,
}

impl ContentColumns {
    fn push(&mut self, key: ContentKey, facts: &Facts, raw: &Value) {
        let search_text = search_text(raw);
        let part_number = facts
            .part_number
            .iter()
            .map(|n| ("part_number", identifiers::normalize(n)));
        let nsns = facts
            .nsns
            .iter()
            .chain(&facts.nsn)
            .map(|n| ("nsn", identifiers::normalize(n)));
        let words = identifiers::extract(&search_text)
            .into_iter()
            .map(|w| ("text", w));
        let found: BTreeSet<_> = part_number
            .chain(nsns)
            .chain(words)
            .filter(|(_, id)| !id.is_empty())
            .collect();
        for (kind, identifier) in found {
            self.identifier_ids.push(key.block_id.clone());
            self.identifier_tenants.push(key.tenant_id.clone());
            self.identifier_kinds.push(kind);
            self.identifiers.push(identifier);
        }
        self.ids.push(key.block_id);
        self.tenants.push(key.tenant_id);
        self.contents.push(SqlJson(raw.clone()));
        self.search_texts.push(search_text);
    }
}

/// `text` holds everything printed, so the split-up `fields` add nothing.
fn search_text(content: &Value) -> String {
    content["text"].as_str().unwrap_or_default().to_owned()
}

async fn save(
    state: &AppState,
    bundle: Bytes,
    raw: &Value,
    document: &Document,
    asset_paths: Vec<String>,
    rows: Rows,
) -> Result<(), ApiError> {
    let Rows {
        blocks,
        links,
        contents,
    } = rows;
    let mut tx = state.pool.begin().await?;

    // The upsert locks the manual's row, so two ingests of it run in turn. The
    // row is kept because its assets are uploaded separately.
    sqlx::query(
        "INSERT INTO manuals (id, title, revision, visibility, page_count, document, asset_paths)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
             title = excluded.title, revision = excluded.revision,
             visibility = excluded.visibility, page_count = excluded.page_count,
             document = excluded.document, asset_paths = excluded.asset_paths,
             ingested_at = now()",
    )
    .bind(&document.document_id)
    .bind(&document.title)
    .bind(&document.revision)
    .bind(&document.source.visibility)
    .bind(document.source.page_count)
    .bind(SqlJson(raw))
    .bind(&asset_paths)
    .execute(&mut *tx)
    .await
    .map_err(constraint)?;

    let mut unused: Vec<Option<String>> = sqlx::query_scalar(
        "DELETE FROM assets WHERE manual_id = $1 AND path <> ALL ($2) RETURNING object_key",
    )
    .bind(&document.document_id)
    .bind(&asset_paths)
    .fetch_all(&mut *tx)
    .await?;

    sqlx::query("DELETE FROM blocks WHERE manual_id = $1")
        .bind(&document.document_id)
        .execute(&mut *tx)
        .await?;

    sqlx::query(
        "INSERT INTO blocks (manual_id, id, key, parent_id, type, ord, page, public, annotation, seq)
         SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::int[],
                                  $7::int[], $8::bool[], $9::jsonb[]) WITH ORDINALITY",
    )
    .bind(&document.document_id)
    .bind(blocks.ids)
    .bind(blocks.keys)
    .bind(blocks.parents)
    .bind(blocks.types)
    .bind(blocks.orders)
    .bind(blocks.pages)
    .bind(blocks.public)
    .bind(blocks.annotations)
    .execute(&mut *tx)
    .await
    .map_err(constraint)?;

    sqlx::query(
        "INSERT INTO block_links (block_id, ord, type, target, ref)
         SELECT * FROM unnest($1::text[], $2::int[], $3::text[], $4::text[], $5::text[])",
    )
    .bind(links.ids)
    .bind(links.orders)
    .bind(links.types)
    .bind(links.targets)
    .bind(links.refs)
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
        "INSERT INTO identifiers (block_id, tenant_id, kind, normalized)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[])",
    )
    .bind(contents.identifier_ids)
    .bind(contents.identifier_tenants)
    .bind(contents.identifier_kinds)
    .bind(contents.identifiers)
    .execute(&mut *tx)
    .await?;

    index::build(&mut tx, &document.document_id).await?;

    let sha256 = files::sha256(&bundle);
    let key = files::key(&document.document_id, "bundle", "bundle.json", &sha256);
    // The original PDF of another revision is not this manual's source.
    let replaced: Vec<Option<String>> = sqlx::query_scalar(
        "DELETE FROM manual_files
         WHERE manual_id = $1 AND CASE kind WHEN 'source' THEN sha256 IS DISTINCT FROM $2
                                            WHEN 'bundle' THEN object_key <> $3 END
         RETURNING object_key",
    )
    .bind(&document.document_id)
    .bind(&document.source.sha256)
    .bind(&key)
    .fetch_all(&mut *tx)
    .await?;
    unused.extend(replaced);
    sqlx::query(SAVE_FILE)
        .bind(&document.document_id)
        .bind("bundle")
        .bind(sha256)
        .bind(&key)
        .execute(&mut *tx)
        .await?;
    state.files.put(&key, bundle).await?;

    tx.commit().await?;
    state.files.delete(unused.into_iter().flatten()).await;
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
