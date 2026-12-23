use axum::{
    Json,
    extract::{Path, Query, State},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;
use time::OffsetDateTime;

use crate::{AppState, OPEN_LIBRARY, error::ApiError};

#[derive(Serialize, FromRow)]
pub struct Manual {
    id: String,
    title: String,
    revision: Option<String>,
    license: String,
    source_url: Option<String>,
    page_count: Option<i32>,
    block_count: i64,
    record: Value,
    #[serde(with = "time::serde::rfc3339")]
    ingested_at: OffsetDateTime,
}

pub async fn list_manuals(State(state): State<AppState>) -> Result<Json<Vec<Manual>>, ApiError> {
    let manuals = sqlx::query_as(
        "SELECT m.*, (SELECT count(*) FROM blocks b WHERE b.manual_id = m.id) AS block_count
         FROM manuals m WHERE visibility = 'public' ORDER BY title, id",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(manuals))
}

pub async fn get_manual(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Manual>, ApiError> {
    let manual = sqlx::query_as(
        "SELECT m.*, (SELECT count(*) FROM blocks b WHERE b.manual_id = m.id) AS block_count
         FROM manuals m WHERE visibility = 'public' AND id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound)?;
    Ok(Json(manual))
}

/// A block as clients see it: both halves of the pipeline's record.
#[derive(Serialize, FromRow)]
pub struct Block {
    manual_id: String,
    annotation: Value,
    content: Option<Value>,
}

#[derive(Deserialize)]
pub struct BlockFilter {
    page: Option<i32>,
    r#type: Option<String>,
    /// Return the blocks after this many, in page order.
    #[serde(default)]
    offset: i64,
    limit: Option<i64>,
}

pub async fn list_blocks(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(filter): Query<BlockFilter>,
) -> Result<Json<Vec<Block>>, ApiError> {
    let public: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM manuals WHERE id = $1 AND visibility = 'public')",
    )
    .bind(&id)
    .fetch_one(&state.pool)
    .await?;
    if !public {
        return Err(ApiError::NotFound);
    }
    let blocks = sqlx::query_as(
        "SELECT b.manual_id, b.annotation, c.content
         FROM blocks b LEFT JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = $2
         WHERE b.manual_id = $1
           AND ($3::int IS NULL OR b.page = $3)
           AND ($4::text IS NULL OR b.type = $4)
         ORDER BY b.page NULLS FIRST, b.ord, b.id
         OFFSET $5 LIMIT $6",
    )
    .bind(&id)
    .bind(OPEN_LIBRARY)
    .bind(filter.page)
    .bind(filter.r#type)
    .bind(filter.offset.max(0))
    .bind(filter.limit.unwrap_or(500).clamp(1, 2000))
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(blocks))
}

#[derive(Serialize)]
pub struct BlockDetail {
    #[serde(flatten)]
    block: Block,
    /// From the top of the manual down to this block's parent.
    ancestors: Vec<Block>,
    children: Vec<Block>,
    links: Vec<ResolvedLink>,
}

#[derive(Serialize, FromRow)]
struct ResolvedLink {
    r#type: String,
    /// "out" is a link this block makes, "in" one that points at it.
    direction: String,
    block_id: String,
    /// Null when the link points at a block that does not exist.
    annotation: Option<Value>,
    content: Option<Value>,
}

pub async fn get_block(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<BlockDetail>, ApiError> {
    let block: Block = sqlx::query_as(
        "SELECT b.manual_id, b.annotation, c.content
         FROM blocks b JOIN manuals m ON m.id = b.manual_id AND m.visibility = 'public'
         LEFT JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = $2
         WHERE b.id = $1",
    )
    .bind(&id)
    .bind(OPEN_LIBRARY)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound)?;

    // Parents and children always belong to the same manual. Links may cross to
    // another one, so they check its visibility too.
    let ancestors = sqlx::query_as(
        "WITH RECURSIVE up AS (
             SELECT parent_id, 0 AS depth FROM blocks WHERE id = $1
             UNION ALL
             SELECT b.parent_id, up.depth + 1 FROM up JOIN blocks b ON b.id = up.parent_id
         )
         SELECT b.manual_id, b.annotation, c.content
         FROM up JOIN blocks b ON b.id = up.parent_id
         LEFT JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = $2
         ORDER BY up.depth DESC",
    )
    .bind(&id)
    .bind(OPEN_LIBRARY)
    .fetch_all(&state.pool);

    let children = sqlx::query_as(
        "SELECT b.manual_id, b.annotation, c.content
         FROM blocks b LEFT JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = $2
         WHERE b.parent_id = $1 ORDER BY b.ord, b.id",
    )
    .bind(&id)
    .bind(OPEN_LIBRARY)
    .fetch_all(&state.pool);

    let links = sqlx::query_as(
        "WITH ends AS (
             SELECT type, 'out' AS direction, target AS block_id FROM block_links WHERE block_id = $1
             UNION ALL
             SELECT type, 'in', block_id FROM block_links WHERE target = $1
         )
         SELECT e.type, e.direction, e.block_id, b.annotation, c.content
         FROM ends e
         LEFT JOIN blocks b ON b.id = e.block_id
         LEFT JOIN manuals m ON m.id = b.manual_id
         LEFT JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = $2
         WHERE m.visibility IS DISTINCT FROM 'private'
         ORDER BY e.direction DESC, e.type, b.page, b.ord, e.block_id",
    )
    .bind(&id)
    .bind(OPEN_LIBRARY)
    .fetch_all(&state.pool);

    let (ancestors, children, links) = tokio::try_join!(ancestors, children, links)?;
    Ok(Json(BlockDetail {
        block,
        ancestors,
        children,
        links,
    }))
}
