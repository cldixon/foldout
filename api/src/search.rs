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
    pub(crate) q: String,
    pub(crate) manual: Option<String>,
    pub(crate) limit: Option<i64>,
}

#[derive(FromRow)]
struct Row {
    manual_title: String,
    annotation: Value,
    content: Value,
    snippet: String,
    matched: String,
}

#[derive(Serialize)]
pub struct Hit {
    pub(crate) manual_title: String,
    pub(crate) annotation: Value,
    pub(crate) content: Value,
    pub(crate) snippet: Vec<Segment>,
    /// "identifier", "identifier_prefix" or "text".
    pub(crate) matched: String,
}

#[derive(Debug, PartialEq, Serialize)]
pub(crate) struct Segment {
    pub(crate) text: String,
    pub(crate) hit: bool,
}

/// Exact part and stock numbers come first, then other exact codes, then codes
/// that start with the query, then full-text matches. In each group, parts-list
/// rows come before the index entries that repeat them.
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
             SELECT block_id, CASE WHEN kind = 'text' THEN 1 ELSE 0 END AS tier, 0::real AS rank
             FROM identifiers WHERE tenant_id = $2 AND normalized = $3
             UNION ALL
             SELECT block_id, 2, 0 FROM identifiers
             WHERE tenant_id = $2 AND normalized LIKE $3 || '%'
             UNION ALL
             SELECT block_id, 3, ts_rank_cd(search, websearch_to_tsquery('english', $1), 1)
             FROM block_contents
             WHERE tenant_id = $2 AND search @@ websearch_to_tsquery('english', $1)
         ), best AS (
             SELECT block_id, min(tier) AS tier, max(rank) AS rank FROM hits GROUP BY block_id
         ), top AS (
             SELECT b.*, best.tier, best.rank,
                    row_number() OVER (ORDER BY best.tier, b.type <> 'part_row', best.rank DESC,
                                                b.manual_id, b.seq) AS place
             FROM best JOIN open_blocks b ON b.id = best.block_id
             WHERE ($4::text IS NULL OR b.manual_id = $4) AND b.type <> 'callout'
             ORDER BY place LIMIT $5
         )
         SELECT coalesce(m.document ->> 'short_title', m.title) AS manual_title, top.annotation, top.content,
                ts_headline('english', top.search_text, websearch_to_tsquery('english', $1), $6) AS snippet,
                (ARRAY['identifier', 'identifier', 'identifier_prefix', 'text'])[top.tier + 1] AS matched
         FROM top JOIN manuals m ON m.id = top.manual_id
         ORDER BY top.place",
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
    pub(crate) manual_title: String,
    pub(crate) annotation: Value,
    pub(crate) content: Value,
}

/// Every parts-list row with this part number or national stock number, however
/// it is punctuated.
pub async fn resolve_part(
    State(state): State<AppState>,
    Path(number): Path<String>,
) -> Result<Json<Vec<PartMatch>>, ApiError> {
    let rows = sqlx::query_as(
        "SELECT DISTINCT coalesce(m.document ->> 'short_title', m.title) AS manual_title, b.annotation, b.content, b.manual_id, b.seq
         FROM identifiers i
         JOIN open_blocks b ON b.id = i.block_id AND b.type = 'part_row'
         JOIN manuals m ON m.id = b.manual_id
         WHERE i.tenant_id = $1 AND i.kind IN ('part_number', 'nsn') AND i.normalized = $2
         ORDER BY b.manual_id, b.seq LIMIT 200",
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
