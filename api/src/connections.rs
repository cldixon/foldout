//! What ties manuals together: parts that are used in several places, and the
//! publications that manuals tell their readers to go to.

use std::{
    collections::{HashMap, HashSet},
    ops::Range,
};

use axum::{
    Json,
    extract::{Query, State},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;

use crate::{AppState, OPEN_LIBRARY, error::ApiError, identifiers, search::Segment};

#[derive(Deserialize)]
pub struct PartsQuery {
    /// Alone, counts only what is in this manual. With `min_manuals` of 2 or
    /// more, keeps the parts that this manual lists and counts every manual.
    manual: Option<String>,
    min_manuals: Option<i64>,
    limit: Option<i64>,
}

#[derive(Serialize)]
pub struct CommonParts {
    /// How many parts there are, of which `parts` holds the first.
    total: i64,
    parts: Vec<CommonPart>,
}

#[derive(Serialize, FromRow)]
struct CommonPart {
    #[serde(skip)]
    total: i64,
    part_number: String,
    description: String,
    nsns: Vec<String>,
    /// The makers' codes. Two makers can use one number for different parts.
    cagecs: Vec<String>,
    manuals: i64,
    /// The list of bulk items is not a figure.
    figures: i64,
    rows: i64,
    /// The quantities that are numbers, added up. Null when none is.
    quantity: Option<i64>,
    /// Rows with another quantity, such as V for "as required".
    rows_without_quantity: i64,
    places: Value,
}

/// Parts that are in more than one manual or more than one figure, by part
/// number. The most widely used come first.
pub async fn common_parts(
    State(state): State<AppState>,
    Query(query): Query<PartsQuery>,
) -> Result<Json<CommonParts>, ApiError> {
    let parts: Vec<CommonPart> = sqlx::query_as(
        "WITH uses AS MATERIALIZED (
             SELECT i.normalized, b.id, b.manual_id, b.seq, b.page, b.annotation -> 'data' AS data,
                    nullif(b.annotation -> 'data' ->> 'figure', 'BULK') AS figure,
                    CASE WHEN b.annotation -> 'data' ->> 'quantity' ~ '^[0-9]{1,9}$'
                         THEN (b.annotation -> 'data' ->> 'quantity')::bigint END AS quantity,
                    coalesce(b.content -> 'fields' ->> 'description', b.content ->> 'text', '') AS description
             FROM identifiers i
             JOIN open_blocks b ON b.id = i.block_id AND b.type = 'part_row'
             WHERE i.tenant_id = $1 AND i.kind = 'part_number'
               AND ($2::text IS NULL OR $3 > 1 OR b.manual_id = $2)
         ), common AS (
             SELECT normalized, count(*) OVER () AS total, count(DISTINCT manual_id) AS manuals,
                    count(DISTINCT (manual_id, figure)) FILTER (WHERE figure IS NOT NULL) AS figures,
                    count(*) AS rows, sum(quantity)::bigint AS quantity,
                    count(*) FILTER (WHERE quantity IS NULL) AS rows_without_quantity,
                    (array_agg(data ->> 'part_number' ORDER BY manual_id, seq))[1] AS part_number,
                    -- Some lists cut a description short, so the longest says most.
                    (array_agg(description ORDER BY length(description) DESC, manual_id, seq))[1] AS description
             FROM uses GROUP BY normalized
             HAVING count(DISTINCT manual_id) >= $3
                AND (count(DISTINCT manual_id) > 1 OR count(DISTINCT figure) > 1)
                AND ($2::text IS NULL OR bool_or(manual_id = $2))
             ORDER BY manuals DESC, figures DESC, rows DESC, normalized
             LIMIT $4
         )
         SELECT c.*,
                ARRAY(SELECT DISTINCT nsn FROM uses u, jsonb_array_elements_text(u.data -> 'nsns') AS nsn
                      WHERE u.normalized = c.normalized ORDER BY nsn) AS nsns,
                ARRAY(SELECT DISTINCT u.data ->> 'cagec' FROM uses u
                      WHERE u.normalized = c.normalized AND u.data ->> 'cagec' <> '' ORDER BY 1) AS cagecs,
                (SELECT jsonb_agg(jsonb_build_object(
                            'manual_id', u.manual_id,
                            'manual_title', coalesce(m.document ->> 'short_title', m.title),
                            'block_id', u.id, 'page', u.page, 'figure', u.figure,
                            'figure_title', f.annotation -> 'data' ->> 'title',
                            'item', u.data ->> 'item', 'quantity', u.data ->> 'quantity')
                        ORDER BY u.manual_id, u.seq)
                 FROM uses u
                 JOIN manuals m ON m.id = u.manual_id
                 LEFT JOIN open_blocks f ON f.manual_id = u.manual_id AND f.key = 'fig-' || u.figure
                 WHERE u.normalized = c.normalized) AS places
         FROM common c ORDER BY manuals DESC, figures DESC, rows DESC, normalized",
    )
    .bind(OPEN_LIBRARY)
    .bind(query.manual)
    .bind(query.min_manuals.unwrap_or(1).max(1))
    .bind(query.limit.unwrap_or(50).clamp(1, 500))
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(CommonParts {
        total: parts.first().map_or(0, |part| part.total),
        parts,
    }))
}

#[derive(Deserialize)]
pub struct PublicationsQuery {
    /// Only what this manual cites.
    manual: Option<String>,
}

#[derive(Serialize)]
pub struct Publication {
    /// Its number as US military publications are cited, such as "TM 5-692-2".
    name: String,
    /// The library's copy. Null when the library does not have it.
    manual: Option<LibraryManual>,
    /// How many blocks cite it.
    passages: usize,
    /// How many manuals cite it.
    manuals: usize,
    /// The first of those blocks, in reading order.
    citations: Vec<Citation>,
}

#[derive(Clone, Serialize)]
struct LibraryManual {
    id: String,
    title: String,
}

#[derive(Serialize)]
struct Citation {
    manual_id: String,
    manual_title: String,
    block_id: String,
    page: Option<i32>,
    snippet: Vec<Segment>,
}

const MAX_CITATIONS: usize = 100;

#[derive(FromRow)]
struct Holding {
    id: String,
    title: String,
    /// The manual's `identifiers`, as `[{ "system": "Army TM", "value": "5-693" }]`.
    identifiers: Option<Value>,
}

#[derive(FromRow)]
struct Passage {
    id: String,
    manual_id: String,
    page: Option<i32>,
    text: String,
}

/// The publications that the manuals' text names, the most cited first.
///
/// The text is read on each request. With many more manuals, citations should
/// be found once, as a manual is loaded.
pub async fn cited_publications(
    State(state): State<AppState>,
    Query(query): Query<PublicationsQuery>,
) -> Result<Json<Vec<Publication>>, ApiError> {
    let holdings: Vec<Holding> = sqlx::query_as(
        "SELECT id, coalesce(document ->> 'short_title', title) AS title,
                document -> 'identifiers' AS identifiers
         FROM manuals WHERE visibility = 'public' ORDER BY id",
    )
    .fetch_all(&state.pool)
    .await?;
    let known = KnownNumbers::new(&holdings);
    let numbers: Vec<&str> = known.numbers.iter().map(|n| n.squeezed.as_str()).collect();

    // Contents lists and indexes repeat what is elsewhere, and a form names
    // publications only as an example of how to fill it in.
    let passages: Vec<Passage> = sqlx::query_as(
        r"SELECT b.id, b.manual_id, b.page, b.search_text AS text
          FROM open_blocks b
          WHERE ($1::text IS NULL OR b.manual_id = $1)
            AND b.type NOT IN ('toc_entry', 'index_entry', 'callout', 'form')
            AND (b.search_text ~ '\m(TM|TO|FM|TB|TC|AR|SB|LO|MWO|CTA)s?\M|\mPAM\M|\mMIL-(STD|HDBK)-'
                 OR b.id IN (SELECT block_id FROM identifiers
                             WHERE tenant_id = $2 AND normalized = ANY ($3)))
          ORDER BY b.manual_id, b.seq",
    )
    .bind(query.manual)
    .bind(OPEN_LIBRARY)
    .bind(numbers)
    .fetch_all(&state.pool)
    .await?;

    let titles: HashMap<&str, &str> = holdings
        .iter()
        .map(|h| (h.id.as_str(), h.title.as_str()))
        .collect();
    let mut found: Vec<Publication> = Vec::new();
    // Where each publication is in `found`, by the id of the library's copy or else by its number,
    // because a manual with several numbers is one publication.
    let mut at: HashMap<String, usize> = HashMap::new();
    let mut citing: HashSet<(usize, &str)> = HashSet::new();
    for passage in &passages {
        let mut here = HashSet::new();
        for mention in mentions(&passage.text, &known) {
            let holders = known.holders(&mention.name);
            if holders.contains(&passage.manual_id.as_str()) {
                continue; // The manual names itself.
            }
            let holder = holders.first().copied();
            let key = holder.unwrap_or(&mention.name).to_owned();
            if !here.insert(key.clone()) {
                continue;
            }
            let index = *at.entry(key).or_insert_with(|| {
                found.push(Publication {
                    name: mention.name.clone(),
                    manual: holder.map(|id| LibraryManual {
                        id: id.to_owned(),
                        title: titles[id].to_owned(),
                    }),
                    passages: 0,
                    manuals: 0,
                    citations: Vec::new(),
                });
                found.len() - 1
            });
            let publication = &mut found[index];
            publication.passages += 1;
            if citing.insert((index, &passage.manual_id)) {
                publication.manuals += 1;
            }
            if publication.citations.len() < MAX_CITATIONS {
                publication.citations.push(Citation {
                    manual_id: passage.manual_id.clone(),
                    manual_title: titles
                        .get(passage.manual_id.as_str())
                        .copied()
                        .unwrap_or_default()
                        .to_owned(),
                    block_id: passage.id.clone(),
                    page: passage.page,
                    snippet: excerpt(&passage.text, mention.range),
                });
            }
        }
    }
    found.sort_by(|a, b| (b.passages, &a.name).cmp(&(a.passages, &b.name)));
    Ok(Json(found))
}

/// How US military publications are numbered: a series, then a number. With
/// each series are the fewest parts between dashes and the fewest digits that
/// its numbers have. They keep out words that look like a series, as in
/// "TO 10-15 PSI", "TB 1-4" (a terminal) or "SB 2" (a switch).
///
/// Citations are matched by this numbering and by the identifiers of the
/// manuals in the library, because US military manuals are what it holds.
/// Civilian standards such as "IEEE 450" are not found. Nor are the other
/// numbers of a joint publication: "TM 5-683 NAVFAC MO-116" is TM 5-683.
const SERIES: [(&str, usize, usize); 13] = [
    ("TM", 2, 3),
    ("TO", 3, 4),
    ("FM", 2, 2),
    ("TB", 2, 5),
    ("TC", 2, 3),
    ("AR", 2, 4),
    ("SB", 2, 4),
    ("LO", 3, 5),
    ("MWO", 3, 5),
    ("CTA", 2, 4),
    ("DA PAM", 2, 4),
    ("MIL-STD", 1, 2),
    ("MIL-HDBK", 1, 2),
];

#[derive(Debug, PartialEq)]
struct Mention {
    name: String,
    range: Range<usize>,
}

/// The number of a manual in the library.
struct KnownNumber {
    manual_id: String,
    /// "TM" of "Army TM".
    series: String,
    /// "TM 5-693".
    name: String,
    squeezed: String,
}

struct KnownNumbers {
    numbers: Vec<KnownNumber>,
}

impl KnownNumbers {
    fn new(holdings: &[Holding]) -> Self {
        let mut numbers = Vec::new();
        for holding in holdings {
            let list = holding.identifiers.as_ref().and_then(Value::as_array);
            for identifier in list.into_iter().flatten() {
                let (Some(system), Some(value)) =
                    (identifier["system"].as_str(), identifier["value"].as_str())
                else {
                    continue;
                };
                let squeezed = identifiers::normalize(value);
                if squeezed.len() < 3 {
                    continue;
                }
                let series = system.split_whitespace().last().unwrap_or_default();
                numbers.push(KnownNumber {
                    manual_id: holding.id.clone(),
                    series: series.to_owned(),
                    name: format!("{series} {}", value.to_uppercase()),
                    squeezed,
                });
            }
        }
        Self { numbers }
    }

    /// The manuals with this number, which can be more than one.
    fn holders(&self, name: &str) -> Vec<&str> {
        let same = self.numbers.iter().filter(|n| n.name == name);
        same.map(|n| n.manual_id.as_str()).collect()
    }

    /// The library's number that a word is. A short one, such as "5-693", could
    /// be a paragraph or a page, so it needs its series before it.
    fn find(&self, word: &str, before: &str) -> Option<&KnownNumber> {
        let squeezed = identifiers::normalize(word);
        self.numbers.iter().find(|n| {
            n.squeezed == squeezed
                && (squeezed.len() >= 8 || before.eq_ignore_ascii_case(&n.series))
        })
    }
}

/// Every publication that a text names, in order.
fn mentions(text: &str, known: &KnownNumbers) -> Vec<Mention> {
    let words = words(text);
    let mut found: Vec<Mention> = Vec::new();
    for (i, range) in words.iter().enumerate() {
        // The number of the last one, which was read with its series.
        if found.last().is_some_and(|m| range.start < m.range.end) {
            continue;
        }
        let word = &text[range.clone()];
        let before = i.checked_sub(1).map_or("", |i| &text[words[i].clone()]);
        if let Some(number) = known.find(word, before) {
            let from = if before.eq_ignore_ascii_case(&number.series) {
                words[i - 1].start
            } else {
                range.start
            };
            found.push(Mention {
                name: number.name.clone(),
                range: from..range.end,
            });
            continue;
        }
        let Some((series, from, at)) = series(word, before, i, &words) else {
            continue;
        };
        let (_, parts, digits) = SERIES[series];
        if let Some((number, length)) = read_number(&text[at..], parts, digits) {
            // The library may write the same number with more in it.
            let next = words.get(i + 1).map(|next| &text[next.clone()]);
            if next.is_some_and(|next| known.find(next, word).is_some()) {
                continue;
            }
            let (name, ..) = SERIES[series];
            let joint = if name.starts_with("MIL-") { '-' } else { ' ' };
            found.push(Mention {
                name: format!("{name}{joint}{number}"),
                range: from..at + length,
            });
        }
    }
    found
}

/// Which series a word names, where the citation starts and where its number
/// can start.
fn series(
    word: &str,
    before: &str,
    i: usize,
    words: &[Range<usize>],
) -> Option<(usize, usize, usize)> {
    let Range { start, end } = words[i];
    let index = |name: &str| SERIES.iter().position(|(series, ..)| *series == name);
    for name in ["MIL-STD", "MIL-HDBK"] {
        if word
            .strip_prefix(name)
            .is_some_and(|rest| rest.starts_with('-'))
        {
            return Some((index(name)?, start, start + name.len() + 1));
        }
    }
    if word == "PAM" && before == "DA" {
        return Some((index("DA PAM")?, words[i - 1].start, end));
    }
    // "TMs 5-682 and 5-683"
    let one = word.strip_suffix('s').unwrap_or(word);
    Some((index(one)?, start, end))
}

/// Reads "5-692-2" from the start of a text. Scans and line breaks spoil some
/// numbers. "5-692- 1" and "5-692-l" are read as 5-692-1, and one that is cut
/// off, such as "5-692-", is no number.
fn read_number(text: &str, min_parts: usize, min_digits: usize) -> Option<(String, usize)> {
    let mut number = String::new();
    let mut at = text.len() - text.trim_start().len();
    while let Some(c) = text[at..].chars().next() {
        let rest = &text[at + c.len_utf8()..];
        match c {
            c if c.is_ascii_alphanumeric() => number.push(c),
            '-' | '‐' | '‑' | '–' => {
                number.push('-');
                let next = rest.trim_start();
                if next.starts_with(|c: char| c.is_ascii_digit()) {
                    at = text.len() - next.len();
                    continue;
                }
            }
            '.' if rest.starts_with(|c: char| c.is_ascii_digit()) => number.push('.'),
            _ => break,
        }
        at += c.len_utf8();
    }

    let mut parts: Vec<String> = Vec::new();
    for part in number.split('-') {
        if !part.is_empty() && part.chars().all(|c| matches!(c, '0'..='9' | 'l' | 'I')) {
            parts.push(part.replace(['l', 'I'], "1"));
        } else if part.contains(|c: char| c.is_ascii_digit()) {
            parts.push(part.to_ascii_uppercase());
        } else if part.len() > 1 && !parts.is_empty() {
            break; // "TM 5-693-based"
        } else {
            return None;
        }
    }
    let digits = parts.iter().flat_map(|part| part.chars());
    let digits = digits.filter(char::is_ascii_digit).count();
    if parts.len() < min_parts
        || digits < min_digits
        || !parts[0].starts_with(|c: char| c.is_ascii_digit())
    {
        return None;
    }
    let mut number = parts.join("-");
    // "-24&P" is a manual that has its parts list in it, and "-24P" is the list alone.
    let rest = &text[at..];
    if rest.starts_with("&P") && !rest[2..].starts_with(char::is_alphanumeric) {
        number.push_str("&P");
        at += 2;
    }
    Some((number, at))
}

/// The words between spaces, without the punctuation around them.
fn words(text: &str) -> Vec<Range<usize>> {
    let offset = |part: &str| part.as_ptr() as usize - text.as_ptr() as usize;
    text.split_whitespace()
        .map(|word| word.trim_matches(|c: char| !c.is_alphanumeric() && c != '-'))
        .filter(|word| !word.is_empty())
        .map(|word| offset(word)..offset(word) + word.len())
        .collect()
}

const EXCERPT_BEFORE: usize = 12;
const EXCERPT_AFTER: usize = 18;

/// A few words either side of a citation, with the citation marked.
fn excerpt(text: &str, hit: Range<usize>) -> Vec<Segment> {
    let words = words(text);
    let first = words.partition_point(|w| w.end <= hit.start);
    let last = words.partition_point(|w| w.start < hit.end);
    let from = first.saturating_sub(EXCERPT_BEFORE);
    let to = words.len().min(last + EXCERPT_AFTER);
    let (start, lead) = if from == 0 {
        (0, "")
    } else {
        (words[from].start, "… ")
    };
    let (end, tail) = if to == words.len() {
        (text.len(), "")
    } else {
        (words[to - 1].end, " …")
    };
    let segments = [
        (format!("{lead}{}", &text[start..hit.start]), false),
        (text[hit.clone()].to_owned(), true),
        (format!("{}{tail}", &text[hit.end..end]), false),
    ];
    segments
        .into_iter()
        .filter(|(text, _)| !text.is_empty())
        .map(|(text, hit)| Segment { text, hit })
        .collect()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn names(text: &str) -> Vec<String> {
        let known = KnownNumbers::new(&[Holding {
            id: "catalog".into(),
            title: "Catalog".into(),
            identifiers: Some(json!([
                { "system": "Army TM", "value": "9-6115-672-24P" },
                { "system": "Air Force TO", "value": "35C2-3-444-34" },
                { "system": "Marine Corps TM", "value": "09244A/09245A-24P/3" },
                { "system": "Army TM", "value": "5-693" },
            ])),
        }]);
        let found = mentions(text, &known);
        found.into_iter().map(|m| m.name).collect()
    }

    #[test]
    fn reads_the_numbers_of_publications() {
        for (text, expected) in [
            ("found in TM 9-6115-672-14. Items", "TM 9-6115-672-14"),
            ("(SEE TM 9-2815-260-24P FOR", "TM 9-2815-260-24P"),
            ("TM 9-2320-280-24&P", "TM 9-2320-280-24&P"),
            ("Section VI, TO 00-5-1. Forward", "TO 00-5-1"),
            ("requirements of AR 700-42.", "AR 700-42"),
            ("FM 3-21.8.", "FM 3-21.8"),
            ("see DA PAM 738-750", "DA PAM 738-750"),
            ("in MIL-HDBK- 419A, Volume 2", "MIL-HDBK-419A"),
            ("TM 5-685/NAVFAC MO-912 Operation", "TM 5-685"),
            ("technical manual (TM) TM 5-682", "TM 5-682"),
            ("non-equipment TM 5-692- 1.", "TM 5-692-1"),
            ("weekly TM 5-692-l", "TM 5-692-1"),
            ("a TM 5-682-based plan", "TM 5-682"),
        ] {
            assert_eq!(names(text), [expected], "{text}");
        }
    }

    #[test]
    fn leaves_out_what_only_looks_like_one() {
        for text in [
            "TM 5-692-",
            "TM\nTechnical Manual",
            "INSULATION,PANEL,TO..................2",
            "TIGHTEN TO 10-15 PSI",
            "BOARD TB2, TB 1-4, SB 2",
            "PER MIL-R-6130, CUT TO LENGTH",
            "DA Form 2028-2",
            "Little Rock, AR 72201",
            "IEEE 450",
            "paragraph 5-693",
        ] {
            assert_eq!(names(text), [""; 0], "{text}");
        }
    }

    #[test]
    fn knows_the_numbers_of_the_library() {
        for (text, expected) in [
            ("TM 9-6115-672-24P", "TM 9-6115-672-24P"),
            (
                "MARINE CORPS TM 09244A/09245A-24P/3",
                "TM 09244A/09245A-24P/3",
            ),
            ("Order 35C2-3-444-34, dated", "TO 35C2-3-444-34"),
            ("(TM 5-693)", "TM 5-693"),
        ] {
            assert_eq!(names(text), [expected], "{text}");
        }
    }

    #[test]
    fn cuts_an_excerpt_around_the_citation() {
        let text = format!("{}see TM 5-682 {}", "a ".repeat(40), "b ".repeat(40));
        let at = text.find("TM").unwrap();
        let segments = excerpt(&text, at..at + 8);
        assert_eq!(segments[1].text, "TM 5-682");
        assert!(segments[1].hit);
        assert_eq!(segments[0].text, format!("… {}see ", "a ".repeat(11)));
        assert!(segments[2].text.ends_with("b …"));
    }
}
