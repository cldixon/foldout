use std::{
    collections::{HashMap, HashSet},
    ops::Range,
};

use axum::{
    Json,
    extract::{Path, Query, State},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;

use crate::{
    AppState, OPEN_LIBRARY,
    error::ApiError,
    identifiers,
    tokens::{self, Tokenizer, Variant, is_stop_word},
};

/// A longer query is cut off here.
const MAX_WORDS: usize = 40;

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
    text: String,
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
    /// For a parts-list row or an index entry: what `/v1/parts/{number}` has under its number.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) listed: Option<Listed>,
}

#[derive(Clone, Default, Serialize)]
pub struct Listed {
    pub(crate) times: usize,
    /// The usable-on codes of its rows, with the manual that each is from. Null when a row has
    /// none, because that row fits every model.
    pub(crate) usable_on: Option<Vec<UsableOn>>,
}

#[derive(Clone, PartialEq, Serialize)]
pub struct UsableOn {
    pub(crate) manual: String,
    pub(crate) code: String,
}

#[derive(Debug, PartialEq, Serialize)]
pub(crate) struct Segment {
    pub(crate) text: String,
    pub(crate) hit: bool,
}

/// BM25's usual settings: how fast repeats of a word stop counting, and how much
/// a long block is marked down.
const REPEATS: f64 = 1.2;
const LENGTH_PENALTY: f64 = 0.75;

const SNIPPET_WORDS: usize = 30;
const SNIPPET_LEAD: usize = 5;

/// One word of the query, and every term that counts as finding it.
struct Word {
    variants: Vec<Variant>,
}

/// Exact part and stock numbers come first, then other exact codes, then codes
/// that start with the query, then text matches by BM25. In each group,
/// parts-list rows come before the index entries that repeat them.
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
    let tokenizer = Tokenizer::new();
    let words = query_words(q, &tokenizer);
    let scores = term_scores(&state, &words).await?;

    // A word counts once, by its best variant. Blocks that match only in the
    // headings above them are left out, because the heading itself is a hit.
    let rows: Vec<Row> = sqlx::query_as(
        "WITH library AS (
             SELECT greatest(sum(indexed_length) / greatest(sum(indexed_blocks), 1), 1) AS length
             FROM manuals
         ), words AS (
             SELECT t.block_id, q.word, bool_or(t.own) AS own,
                    max(q.score * t.weight / (t.weight + $7 * (1 - $8 + $8 * t.length / library.length))) AS score
             FROM unnest($4::int[], $5::text[], $6::float8[]) AS q (word, term, score)
             JOIN search_terms t ON t.tenant_id = $1 AND t.term = q.term
             CROSS JOIN library
             GROUP BY t.block_id, q.word
         ), hits AS (
             SELECT block_id, CASE WHEN kind = 'text' THEN 1 ELSE 0 END AS tier, 0::float8 AS score
             FROM identifiers WHERE tenant_id = $1 AND normalized = $2
             UNION ALL
             SELECT block_id, 2, 0 FROM identifiers
             WHERE tenant_id = $1 AND normalized LIKE $2 || '%'
             UNION ALL
             SELECT block_id, 3, sum(score) FROM words GROUP BY block_id HAVING bool_or(own)
         ), best AS (
             SELECT block_id, min(tier) AS tier, max(score) AS score FROM hits GROUP BY block_id
         )
         SELECT coalesce(m.document ->> 'short_title', m.title) AS manual_title, b.annotation, b.content,
                coalesce(b.search_text, '') AS text,
                (ARRAY['identifier', 'identifier', 'identifier_prefix', 'text'])[best.tier + 1] AS matched
         FROM best
         JOIN open_blocks b ON b.id = best.block_id
         JOIN manuals m ON m.id = b.manual_id
         WHERE ($3::text IS NULL OR b.manual_id = $3) AND b.type <> 'callout'
           AND ($9::text IS NULL OR numnode(websearch_to_tsquery('english', $9)) = 0
                OR b.search @@ websearch_to_tsquery('english', $9))
         ORDER BY best.tier, b.type <> 'part_row' AND best.tier < 3,
                  -- These repeat words that lead to the real thing.
                  best.score * CASE WHEN b.type IN ('toc_entry', 'index_entry', 'figure_sheet')
                                         OR b.key LIKE 'front/contents-%' THEN 0.5 ELSE 1 END DESC,
                  b.manual_id, b.seq
         LIMIT $10",
    )
    .bind(OPEN_LIBRARY)
    .bind(&identifier)
    .bind(query.manual)
    .bind(scores.words)
    .bind(scores.terms)
    .bind(scores.scores)
    .bind(REPEATS)
    .bind(LENGTH_PENALTY)
    .bind(required(q))
    .bind(query.limit.unwrap_or(25).clamp(1, 100))
    .fetch_all(&state.pool)
    .await?;

    let listed = listed(&state, &rows).await?;
    let hits = rows.into_iter().map(|row| Hit {
        listed: number_of(&row.annotation).map(|n| listed.get(&n).cloned().unwrap_or_default()),
        snippet: snippet(&row.text, &words, identifier.as_deref(), &tokenizer),
        manual_title: row.manual_title,
        annotation: row.annotation,
        content: row.content,
        matched: row.matched,
    });
    Ok(Json(hits.collect()))
}

/// The number that a parts-list row or an index entry is found under.
fn number_of(annotation: &Value) -> Option<String> {
    if !matches!(
        annotation["type"].as_str(),
        Some("part_row" | "index_entry")
    ) {
        return None;
    }
    let data = &annotation["data"];
    let number = data["part_number"].as_str().filter(|n| !n.is_empty());
    let number = number.or(data["nsn"].as_str())?;
    Some(identifiers::normalize(number)).filter(|n| !n.is_empty())
}

/// How often each of these parts is listed and on what, counted over the whole library as
/// `resolve_part` does. The hits alone would miss rows, and count index entries.
async fn listed(state: &AppState, rows: &[Row]) -> Result<HashMap<String, Listed>, ApiError> {
    let numbers: HashSet<String> = rows
        .iter()
        .filter_map(|row| number_of(&row.annotation))
        .collect();
    if numbers.is_empty() {
        return Ok(HashMap::new());
    }
    let found: Vec<(String, String, Value)> = sqlx::query_as(
        "SELECT DISTINCT i.normalized, b.manual_id, b.annotation
         FROM identifiers i
         JOIN open_blocks b ON b.id = i.block_id AND b.type = 'part_row'
         WHERE i.tenant_id = $1 AND i.kind IN ('part_number', 'nsn') AND i.normalized = ANY ($2)
         ORDER BY i.normalized, b.manual_id",
    )
    .bind(OPEN_LIBRARY)
    .bind(Vec::from_iter(numbers))
    .fetch_all(&state.pool)
    .await?;

    let mut listed: HashMap<String, Listed> = HashMap::new();
    for (number, manual, annotation) in found {
        let part = listed.entry(number).or_insert(Listed {
            times: 0,
            usable_on: Some(Vec::new()),
        });
        part.times += 1;
        let codes = annotation["data"]["usable_on"].as_array();
        let Some(codes) = codes.filter(|codes| !codes.is_empty()) else {
            part.usable_on = None;
            continue;
        };
        if let Some(known) = &mut part.usable_on {
            for code in codes.iter().filter_map(Value::as_str) {
                let code = UsableOn {
                    manual: manual.clone(),
                    code: code.to_owned(),
                };
                if !known.contains(&code) {
                    known.push(code);
                }
            }
        }
    }
    Ok(listed)
}

/// The words that say what the query is about, or all of them if none does.
fn query_words(q: &str, tokenizer: &Tokenizer) -> Vec<Word> {
    let all: Vec<&str> = tokens::words(q).into_iter().map(|w| &q[w]).collect();
    let mut telling: Vec<&str> = all.iter().copied().filter(|w| !is_stop_word(w)).collect();
    if telling.is_empty() {
        telling = all;
    }
    let mut seen = HashSet::new();
    telling
        .into_iter()
        .filter(|w| seen.insert(w.to_lowercase()))
        .take(MAX_WORDS)
        .map(|w| Word {
            variants: tokenizer.variants(w),
        })
        .collect()
}

/// "Quoted phrases" that must be there and -words that must not.
fn required(q: &str) -> Option<String> {
    let mut parts = Vec::new();
    // A mark without a pair is an inch mark, as in 1/2" hose.
    let quotes = q.matches('"').count();
    for (i, text) in q.split('"').enumerate() {
        if i % 2 == 1 && i < quotes {
            parts.push(format!("\"{text}\""));
        } else {
            let excluded = text.split_whitespace().filter(|w| {
                w.strip_prefix('-')
                    .is_some_and(|w| w.starts_with(char::is_alphabetic))
            });
            parts.extend(excluded.map(str::to_owned));
        }
    }
    (!parts.is_empty()).then(|| parts.join(" "))
}

#[derive(Default)]
struct TermScores {
    words: Vec<i32>,
    terms: Vec<String>,
    scores: Vec<f64>,
}

/// What each term is worth: the rarer, the more.
async fn term_scores(state: &AppState, words: &[Word]) -> Result<TermScores, ApiError> {
    let terms: Vec<&str> = words
        .iter()
        .flat_map(|w| w.variants.iter().map(|v| v.term.as_str()))
        .collect();
    let counts: HashMap<String, i64> = sqlx::query_as(
        "SELECT term, count(*) FROM search_terms WHERE tenant_id = $1 AND term = ANY ($2) GROUP BY term",
    )
    .bind(OPEN_LIBRARY)
    .bind(terms)
    .fetch_all(&state.pool)
    .await?
    .into_iter()
    .collect();
    let blocks: i64 = sqlx::query_scalar("SELECT coalesce(sum(indexed_blocks), 0) FROM manuals")
        .fetch_one(&state.pool)
        .await?;

    let mut out = TermScores::default();
    for (i, word) in (0..).zip(words) {
        for variant in &word.variants {
            let Some(&count) = counts.get(&variant.term) else {
                continue;
            };
            let (count, blocks) = (count as f64, blocks as f64);
            let rarity = (1.0 + (blocks - count + 0.5) / (count + 0.5)).ln();
            out.words.push(i);
            out.terms.push(variant.term.clone());
            out.scores.push(rarity * f64::from(variant.weight));
        }
    }
    Ok(out)
}

/// The part of the text with the most of the query's words in it.
fn snippet(
    text: &str,
    query: &[Word],
    identifier: Option<&str>,
    tokenizer: &Tokenizer,
) -> Vec<Segment> {
    let words = tokens::words(text);
    // The query word that each printed word matches, if any.
    let matches: Vec<Option<usize>> = words
        .iter()
        .map(|range| {
            let word = &text[range.clone()];
            let terms = tokenizer.terms(word);
            let cut = Tokenizer::cut_term(word);
            query
                .iter()
                .position(|q| {
                    let mut wanted = q.variants.iter().map(|v| &v.term);
                    wanted.any(|t| terms.contains(t) || *t == cut)
                })
                .or_else(|| {
                    identifier
                        .is_some_and(|id| identifiers::normalize(word).starts_with(id))
                        .then_some(query.len())
                })
        })
        .collect();

    let hits = (0..words.len()).filter(|&i| matches[i].is_some());
    let found = |from: &usize| {
        let window = matches
            .iter()
            .skip(*from)
            .take(SNIPPET_WORDS - SNIPPET_LEAD);
        window.flatten().collect::<HashSet<_>>().len()
    };
    // `rev` because the last of equals wins, and the first is wanted.
    let first = hits.rev().max_by_key(found).unwrap_or(0);
    let from = first.saturating_sub(SNIPPET_LEAD);
    let to = words.len().min(from + SNIPPET_WORDS);

    let start = if from == 0 { 0 } else { words[from].start };
    let end = if to == words.len() {
        text.len()
    } else {
        words[to - 1].end
    };
    let mut segments = Vec::new();
    let mut add = |range: Range<usize>, hit| {
        if !range.is_empty() {
            let text = text[range].to_owned();
            segments.push(Segment { text, hit });
        }
    };
    let mut at = start;
    for i in (from..to).filter(|&i| matches[i].is_some()) {
        add(at..words[i].start, false);
        add(words[i].clone(), true);
        at = words[i].end;
    }
    add(at..end, false);
    segments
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

/// A part whose number is almost the one that was asked for.
#[derive(Serialize)]
pub struct ClosePart {
    /// The part number or stock number that is close, as printed.
    number: String,
    description: String,
}

/// A shorter number is one slip away from too many others.
const CLOSE_FROM: usize = 5;
const CLOSE_PARTS: usize = 6;

#[derive(Deserialize)]
pub struct CloseQuery {
    manual: Option<String>,
}

/// The part and stock numbers that are one slip of the pen from this one.
pub async fn close_parts(
    State(state): State<AppState>,
    Path(number): Path<String>,
    Query(query): Query<CloseQuery>,
) -> Result<Json<Vec<ClosePart>>, ApiError> {
    let asked = identifiers::normalize(&number);
    if !(CLOSE_FROM..=64).contains(&asked.len()) {
        return Ok(Json(Vec::new()));
    }
    let length = asked.len() as i32;
    let found: Vec<(String, Value, Value)> = sqlx::query_as(
        "SELECT DISTINCT ON (i.normalized) i.normalized, b.annotation, b.content
         FROM identifiers i
         JOIN open_blocks b ON b.id = i.block_id AND b.type = 'part_row'
         WHERE i.tenant_id = $1 AND i.kind IN ('part_number', 'nsn')
           AND length(i.normalized) BETWEEN $2 - 1 AND $2 + 1
           AND ($3::text IS NULL OR b.manual_id = $3)
         ORDER BY i.normalized, b.manual_id, b.seq",
    )
    .bind(OPEN_LIBRARY)
    .bind(length)
    .bind(query.manual)
    .fetch_all(&state.pool)
    .await?;
    let close = found
        .into_iter()
        .filter(|(number, ..)| one_slip(number, &asked))
        .take(CLOSE_PARTS)
        .map(|(normalized, annotation, content)| {
            let data = &annotation["data"];
            let nsns = data["nsns"].as_array().into_iter().flatten();
            let printed = nsns.chain([&data["part_number"]]).filter_map(Value::as_str);
            let mut printed = printed.filter(|n| identifiers::normalize(n) == normalized);
            ClosePart {
                number: printed.next().unwrap_or(&normalized).to_owned(),
                description: content["fields"]["description"]
                    .as_str()
                    .unwrap_or_default()
                    .to_owned(),
            }
        });
    Ok(Json(close.collect()))
}

/// Whether one character was changed, added, left out, or swapped with the next.
fn one_slip(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    let same = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    let (a, b) = (&a[same..], &b[same..]);
    match (a, b) {
        ([], []) => false,
        ([], [_]) | ([_], []) => true,
        ([], _) | (_, []) => false,
        ([x, rest_a @ ..], [y, rest_b @ ..]) => {
            let swapped = matches!((rest_a, rest_b), ([p, m @ ..], [q, n @ ..]) if x == q && y == p && m == n);
            rest_a == rest_b || rest_a == b || a == rest_b || swapped
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_one_slip_from_two() {
        for (a, b) in [
            ("8821961", "8821962"),
            ("8821961", "8812961"),
            ("8821961", "882196"),
            ("8821961", "88219611"),
            ("8821961", "821961"),
        ] {
            assert!(one_slip(a, b) && one_slip(b, a), "{a} {b}");
        }
        for (a, b) in [
            ("8821961", "8821961"),
            ("8821961", "8821888"),
            ("8821961", "88219"),
            ("8821961", "1821968"),
        ] {
            assert!(!one_slip(a, b), "{a} {b}");
        }
    }

    fn highlighted(q: &str, text: &str) -> (String, Vec<String>) {
        let tokenizer = Tokenizer::new();
        let id = identifiers::normalize(q);
        let segments = snippet(text, &query_words(q, &tokenizer), Some(&id), &tokenizer);
        let hits = segments.iter().filter(|s| s.hit);
        let hits = hits.map(|s| s.text.clone()).collect();
        (segments.into_iter().map(|s| s.text).collect(), hits)
    }

    #[test]
    fn marks_the_words_that_match() {
        let text = "1 88-21210 CABLE,battery <b>";
        for (q, hits) in [
            ("8821210", vec!["88-21210"]),
            ("88-212", vec!["88-21210"]),
            ("how are batteries cabled", vec!["CABLE", "battery"]),
            ("pump", vec![]),
        ] {
            assert_eq!(
                highlighted(q, text),
                (
                    text.to_owned(),
                    hits.iter().map(|s| s.to_string()).collect()
                ),
                "{q}"
            );
        }
    }

    #[test]
    fn cuts_a_long_text_around_the_matches() {
        let text = format!(
            "fuel {}drain the fuel filter {}",
            "word ".repeat(100),
            "word ".repeat(100)
        );
        let (shown, hits) = highlighted("drain fuel filter", &text);
        assert_eq!(hits, ["drain", "fuel", "filter"]);
        assert_eq!(shown.split_whitespace().count(), SNIPPET_WORDS);
    }

    #[test]
    fn reads_phrases_and_exclusions() {
        assert_eq!(required("pump 88-21210 -5"), None);
        assert_eq!(
            required("\"fuel oil\" pump -diesel").as_deref(),
            Some("\"fuel oil\" -diesel")
        );
        assert_eq!(required("1/2\" hose"), None);
    }
}
