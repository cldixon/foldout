use axum::{
    Json,
    extract::{Path, Query, State},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;

use crate::{AppState, OPEN_LIBRARY, error::ApiError, identifiers};

/// Marks around matched words. Control characters cannot appear in real text.
const HIT_START: char = '\u{2}';
const HIT_END: char = '\u{3}';

#[derive(Deserialize)]
pub struct SearchQuery {
    q: String,
    manual: Option<String>,
    limit: Option<i64>,
}

#[derive(FromRow)]
struct Row {
    manual_id: String,
    manual_title: String,
    annotation: Value,
    content: Value,
    snippet: String,
    matched: String,
}

#[derive(Serialize)]
pub struct Hit {
    manual_id: String,
    manual_title: String,
    annotation: Value,
    content: Value,
    snippet: Vec<Segment>,
    /// "identifier", "identifier_prefix" or "text".
    matched: String,
}

#[derive(Debug, PartialEq, Serialize)]
struct Segment {
    text: String,
    hit: bool,
}

/// Exact part numbers and codes come first, then ones that start with the
/// query, then full-text matches by rank.
pub async fn search(
    State(state): State<AppState>,
    Query(query): Query<SearchQuery>,
) -> Result<Json<Vec<Hit>>, ApiError> {
    let q = query.q.trim();
    if q.is_empty() {
        return Ok(Json(Vec::new()));
    }
    let identifier = Some(identifiers::normalize(q))
        .filter(|id| id.len() >= 3 && id.bytes().any(|b| b.is_ascii_digit()));

    let rows: Vec<Row> = sqlx::query_as(
        "WITH hits AS (
             SELECT block_id, 0 AS tier, 0::real AS rank FROM identifiers
             WHERE tenant_id = $2 AND normalized = $3
             UNION ALL
             SELECT block_id, 1, 0 FROM identifiers
             WHERE tenant_id = $2 AND normalized LIKE $3 || '%'
             UNION ALL
             SELECT block_id, 2, ts_rank_cd(search, websearch_to_tsquery('english', $1), 1)
             FROM block_contents
             WHERE tenant_id = $2 AND search @@ websearch_to_tsquery('english', $1)
         ), best AS (
             SELECT block_id, min(tier) AS tier, max(rank) AS rank FROM hits GROUP BY block_id
         ), top AS (
             SELECT m.id AS manual_id, m.title AS manual_title, b.id, b.annotation, b.page, b.ord,
                    best.tier, best.rank
             FROM best
             JOIN blocks b ON b.id = best.block_id
             JOIN manuals m ON m.id = b.manual_id AND m.visibility = 'public'
             WHERE $4::text IS NULL OR m.id = $4
             ORDER BY best.tier, best.rank DESC, m.id, b.page, b.ord
             LIMIT $5
         )
         SELECT top.manual_id, top.manual_title, top.annotation, c.content,
                ts_headline('english', c.search_text, websearch_to_tsquery('english', $1), $6) AS snippet,
                (ARRAY['identifier', 'identifier_prefix', 'text'])[top.tier + 1] AS matched
         FROM top JOIN block_contents c ON c.block_id = top.id AND c.tenant_id = $2
         ORDER BY top.tier, top.rank DESC, top.manual_id, top.page, top.ord",
    )
    .bind(q)
    .bind(OPEN_LIBRARY)
    .bind(identifier)
    .bind(query.manual)
    .bind(query.limit.unwrap_or(25).clamp(1, 100))
    .bind(format!("StartSel={HIT_START}, StopSel={HIT_END}, MaxWords=30, MinWords=12"))
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(rows.into_iter().map(Hit::from).collect()))
}

impl From<Row> for Hit {
    fn from(row: Row) -> Self {
        Self {
            manual_id: row.manual_id,
            manual_title: row.manual_title,
            annotation: row.annotation,
            content: row.content,
            snippet: segments(&row.snippet),
            matched: row.matched,
        }
    }
}

fn segments(snippet: &str) -> Vec<Segment> {
    let mut out = Vec::new();
    let mut hit = false;
    for text in snippet.split([HIT_START, HIT_END]) {
        if !text.is_empty() {
            out.push(Segment {
                text: text.to_owned(),
                hit,
            });
        }
        hit = !hit;
    }
    out
}

#[derive(Serialize, FromRow)]
pub struct PartMatch {
    manual_id: String,
    manual_title: String,
    annotation: Value,
    content: Value,
}

/// Every parts-list row that carries this part number, however it is punctuated.
pub async fn resolve_part(
    State(state): State<AppState>,
    Path(number): Path<String>,
) -> Result<Json<Vec<PartMatch>>, ApiError> {
    let rows = sqlx::query_as(
        "SELECT m.id AS manual_id, m.title AS manual_title, b.annotation, c.content
         FROM identifiers i
         JOIN blocks b ON b.id = i.block_id AND b.type = 'part_row'
         JOIN manuals m ON m.id = b.manual_id AND m.visibility = 'public'
         JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = i.tenant_id
         WHERE i.tenant_id = $1 AND i.normalized = $2
         ORDER BY m.id, b.page, b.ord LIMIT 200",
    )
    .bind(OPEN_LIBRARY)
    .bind(identifiers::normalize(&number))
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(rows))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_a_snippet_into_segments() {
        let seg = |text: &str, hit| Segment {
            text: text.into(),
            hit,
        };
        assert_eq!(
            segments("\u{2}Battery\u{3} cable <b>"),
            [seg("Battery", true), seg(" cable <b>", false)]
        );
    }
}
