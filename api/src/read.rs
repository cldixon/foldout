use axum::{
    Json,
    extract::{Path, Query, State},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;
use time::OffsetDateTime;

use crate::{AppState, error::ApiError};

#[derive(Serialize, FromRow)]
pub struct Manual {
    id: String,
    /// document.json from the bundle. The library list leaves out its pages.
    pub(crate) document: Value,
    #[serde(with = "time::serde::rfc3339")]
    ingested_at: OffsetDateTime,
}

pub async fn list_manuals(State(state): State<AppState>) -> Result<Json<Vec<Manual>>, ApiError> {
    let manuals = sqlx::query_as(
        "SELECT id, document - 'pages' AS document, ingested_at
         FROM manuals WHERE visibility = 'public' ORDER BY title, id",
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
        "SELECT id, document, ingested_at FROM manuals WHERE visibility = 'public' AND id = $1",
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
    pub(crate) annotation: Value,
    pub(crate) content: Option<Value>,
}

#[derive(Deserialize)]
pub struct BlockFilter {
    page: Option<i32>,
    r#type: Option<String>,
    key: Option<String>,
    /// Return the blocks after this many, in reading order.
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
    // A block that runs over a page break is on both pages.
    let blocks = sqlx::query_as(
        "SELECT annotation, content FROM open_blocks
         WHERE manual_id = $1
           AND ($2::int IS NULL OR page = $2
                OR annotation -> 'continued' @> jsonb_build_array(jsonb_build_object('page', $2)))
           AND ($3::text IS NULL OR type = $3)
           AND ($4::text IS NULL OR key = $4)
         ORDER BY seq
         OFFSET $5 LIMIT $6",
    )
    .bind(&id)
    .bind(filter.page)
    .bind(filter.r#type)
    .bind(filter.key)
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
    pub(crate) ancestors: Vec<Block>,
    /// Warnings, cautions and notes printed earlier that apply to this block.
    pub(crate) notices: Vec<Block>,
    children: Vec<Block>,
    links: Vec<ResolvedLink>,
}

#[derive(Serialize, FromRow)]
struct ResolvedLink {
    r#type: String,
    /// "out" is a link this block makes, "in" one that points at it.
    direction: String,
    /// The reference as the manual gives it.
    r#ref: Option<String>,
    /// Null when the manual refers to something that was not found.
    annotation: Option<Value>,
    content: Option<Value>,
}

pub async fn get_block(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<BlockDetail>, ApiError> {
    let block: Block = sqlx::query_as("SELECT annotation, content FROM open_blocks WHERE id = $1")
        .bind(&id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(ApiError::NotFound)?;

    let ancestors = sqlx::query_as(
        "WITH RECURSIVE up AS (
             SELECT parent_id, 0 AS depth FROM blocks WHERE id = $1
             UNION ALL
             SELECT b.parent_id, up.depth + 1 FROM up JOIN blocks b ON b.id = up.parent_id
         )
         SELECT b.annotation, b.content
         FROM up JOIN open_blocks b ON b.id = up.parent_id ORDER BY up.depth DESC",
    )
    .bind(&id)
    .fetch_all(&state.pool);

    // A notice applies to the siblings after it, and to all that they contain.
    let notices = sqlx::query_as(
        "WITH RECURSIVE up AS (
             SELECT manual_id, parent_id, seq FROM blocks WHERE id = $1
             UNION ALL
             SELECT b.manual_id, b.parent_id, b.seq FROM up JOIN blocks b ON b.id = up.parent_id
         )
         SELECT n.annotation, n.content
         FROM up JOIN open_blocks n
             ON n.manual_id = up.manual_id AND n.parent_id IS NOT DISTINCT FROM up.parent_id
         WHERE n.type = 'notice' AND n.seq < up.seq ORDER BY n.seq",
    )
    .bind(&id)
    .fetch_all(&state.pool);

    let children = sqlx::query_as(
        "SELECT annotation, content FROM open_blocks WHERE parent_id = $1 ORDER BY ord, id",
    )
    .bind(&id)
    .fetch_all(&state.pool);

    // The pipeline links callouts and rows both ways, which is one link to a
    // reader. A link is also left out when the block at its other end exists but is not public.
    let links = sqlx::query_as(
        "WITH ends AS (
             SELECT type, 'out' AS direction, ref, target AS other, ord
             FROM block_links WHERE block_id = $1
             UNION ALL
             SELECT type, 'in', ref, block_id, ord FROM block_links l
             WHERE target = $1 AND NOT EXISTS (
                 SELECT 1 FROM block_links o
                 WHERE o.block_id = $1 AND o.target = l.block_id AND o.type = l.type)
         )
         SELECT e.type, e.direction, e.ref, b.annotation, b.content
         FROM ends e LEFT JOIN open_blocks b ON b.id = e.other
         WHERE b.id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM blocks WHERE id = e.other)
         ORDER BY e.direction DESC, e.type, b.manual_id, b.seq, e.ord",
    )
    .bind(&id)
    .fetch_all(&state.pool);

    let (ancestors, notices, children, links) =
        tokio::try_join!(ancestors, notices, children, links)?;
    Ok(Json(BlockDetail {
        block,
        ancestors,
        notices,
        children,
        links,
    }))
}

/// All that a linked drawing needs: the sheet, its callouts and the rows of the
/// figure's parts list. Callouts name their rows in `annotation.links`.
#[derive(Serialize)]
pub struct FigureSheet {
    pub(crate) figure: Block,
    pub(crate) sheet: Block,
    pub(crate) callouts: Vec<Block>,
    pub(crate) part_rows: Vec<Block>,
}

pub async fn get_figure_sheet(
    State(state): State<AppState>,
    Path((manual_id, figure, sheet)): Path<(String, String, i32)>,
) -> Result<Json<FigureSheet>, ApiError> {
    let by_key = |key: String| {
        sqlx::query_as::<_, Block>(
            "SELECT annotation, content FROM open_blocks WHERE manual_id = $1 AND key = $2",
        )
        .bind(&manual_id)
        .bind(key)
        .fetch_optional(&state.pool)
    };
    let children = |parent_key: String| {
        sqlx::query_as::<_, Block>(
            "SELECT c.annotation, c.content
             FROM open_blocks p JOIN open_blocks c ON c.parent_id = p.id
             WHERE p.manual_id = $1 AND p.key = $2 ORDER BY c.ord, c.id",
        )
        .bind(&manual_id)
        .bind(parent_key)
        .fetch_all(&state.pool)
    };
    let (figure_block, sheet_block, callouts, part_rows) = tokio::try_join!(
        by_key(format!("fig-{figure}")),
        by_key(format!("fig-{figure}/sheet-{sheet}")),
        children(format!("fig-{figure}/sheet-{sheet}")),
        children(format!("fig-{figure}/parts")),
    )?;
    Ok(Json(FigureSheet {
        figure: figure_block.ok_or(ApiError::NotFound)?,
        sheet: sheet_block.ok_or(ApiError::NotFound)?,
        callouts,
        part_rows,
    }))
}
