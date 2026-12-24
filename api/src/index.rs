//! Builds the BM25 index of a manual from its stored blocks.

use std::collections::{HashMap, HashSet};

use sqlx::{FromRow, PgConnection, PgPool};

use crate::{
    OPEN_LIBRARY,
    tokens::{self, Tokenizer},
};

/// Raise this when the terms or weights change, and the API reindexes every
/// manual when it next starts.
const VERSION: i32 = 1;

/// What a word in a heading above counts, next to one in the block itself. A
/// table row or a step often names its machine only there.
const HEADING_WEIGHT: f32 = 0.3;
/// Long parents are paragraphs whose first words say what the steps are about.
const HEADING_WORDS: usize = 12;

/// Parts catalogs cut item names at this many characters.
const ITEM_NAME_LENGTH: usize = 19;

#[derive(FromRow)]
struct Block {
    id: String,
    parent_id: Option<String>,
    r#type: String,
    public: bool,
    text: Option<String>,
    item_name: Option<String>,
}

#[derive(Default)]
struct Entry {
    weight: f32,
    own: bool,
}

/// Reindexes the manuals whose index an older version of the API built.
pub async fn update(pool: &PgPool) -> sqlx::Result<()> {
    let stale: Vec<String> = sqlx::query_scalar("SELECT id FROM manuals WHERE index_version <> $1")
        .bind(VERSION)
        .fetch_all(pool)
        .await?;
    for manual in stale {
        let mut tx = pool.begin().await?;
        // An ingest of this manual waits, or is waited for.
        sqlx::query("SELECT 1 FROM manuals WHERE id = $1 FOR UPDATE")
            .bind(&manual)
            .execute(&mut *tx)
            .await?;
        build(&mut tx, &manual).await?;
        tx.commit().await?;
        tracing::info!(manual, "reindexed");
    }
    Ok(())
}

/// Replaces the index of one manual. Blocks that search never returns are left
/// out, so that they cannot affect how others rank.
pub async fn build(db: &mut PgConnection, manual: &str) -> sqlx::Result<()> {
    sqlx::query(
        "DELETE FROM search_terms t USING blocks b WHERE b.id = t.block_id AND b.manual_id = $1",
    )
    .bind(manual)
    .execute(&mut *db)
    .await?;

    let blocks: Vec<Block> = sqlx::query_as(
        "SELECT b.id, b.parent_id, b.type, b.public AND m.visibility = 'public' AS public,
                c.search_text AS text, c.content #>> '{fields,description}' AS item_name
         FROM blocks b
         JOIN manuals m ON m.id = b.manual_id
         LEFT JOIN block_contents c ON c.block_id = b.id AND c.tenant_id = $2
         WHERE b.manual_id = $1",
    )
    .bind(manual)
    .bind(OPEN_LIBRARY)
    .fetch_all(&mut *db)
    .await?;

    let by_id: HashMap<&str, &Block> = blocks.iter().map(|b| (b.id.as_str(), b)).collect();
    let tokenizer = Tokenizer::new();
    let mut ids = Vec::new();
    let mut terms = Vec::new();
    let mut weights = Vec::new();
    let mut own = Vec::new();
    let mut lengths = Vec::new();
    let mut indexed = 0;
    let mut total_length = 0.0;
    for block in blocks.iter().filter(|b| b.public && b.r#type != "callout") {
        let (entries, length) = block.entries(&by_id, &tokenizer);
        if entries.is_empty() {
            continue;
        }
        indexed += 1;
        total_length += f64::from(length);
        for (term, entry) in entries {
            ids.push(block.id.as_str());
            terms.push(term);
            weights.push(entry.weight);
            own.push(entry.own);
            lengths.push(length);
        }
    }

    sqlx::query(
        "INSERT INTO search_terms (block_id, tenant_id, term, weight, own, length)
         SELECT block_id, $1, term, weight, own, length
         FROM unnest($2::text[], $3::text[], $4::real[], $5::bool[], $6::real[])
              AS t (block_id, term, weight, own, length)",
    )
    .bind(OPEN_LIBRARY)
    .bind(ids)
    .bind(terms)
    .bind(weights)
    .bind(own)
    .bind(lengths)
    .execute(&mut *db)
    .await?;
    sqlx::query(
        "UPDATE manuals SET index_version = $2, indexed_blocks = $3, indexed_length = $4 WHERE id = $1",
    )
    .bind(manual)
    .bind(VERSION)
    .bind(indexed)
    .bind(total_length)
    .execute(&mut *db)
    .await?;
    Ok(())
}

impl Block {
    /// The block's terms, and its length.
    fn entries(
        &self,
        by_id: &HashMap<&str, &Block>,
        tokenizer: &Tokenizer,
    ) -> (HashMap<String, Entry>, f32) {
        let text = self.text.as_deref().unwrap_or_default();
        let mut entries: HashMap<String, Entry> = HashMap::new();
        let mut length = 0.0;
        for word in tokens::words(text) {
            length += 1.0;
            for term in tokenizer.terms(&text[word]) {
                let entry = entries.entry(term).or_default();
                entry.weight += 1.0;
                entry.own = true;
            }
        }
        if entries.is_empty() {
            return (entries, length);
        }
        if let Some(cut) = self.cut_word() {
            entries.insert(
                Tokenizer::cut_term(cut),
                Entry {
                    weight: 1.0,
                    own: true,
                },
            );
        }

        // A word in several headings counts once.
        let mut heading_words: HashSet<&str> = self.type_words().iter().copied().collect();
        let mut at = self;
        while let Some(parent) = at.parent_id.as_deref().and_then(|id| by_id.get(id)) {
            // Words that must not be shown must not be findable either.
            if parent.public {
                let text = parent.text.as_deref().unwrap_or_default();
                let words = tokens::words(text).into_iter().take(HEADING_WORDS);
                heading_words.extend(words.map(|w| &text[w]));
            }
            at = parent;
        }
        let heading_terms: HashSet<String> = heading_words
            .iter()
            .flat_map(|w| tokenizer.terms(w))
            .collect();
        for term in heading_terms {
            entries.entry(term).or_default().weight += HEADING_WEIGHT;
        }
        length += HEADING_WEIGHT * heading_words.len() as f32;
        (entries, length)
    }

    fn cut_word(&self) -> Option<&str> {
        let name = self
            .item_name
            .as_deref()
            .filter(|n| self.r#type == "part_row" && n.len() == ITEM_NAME_LENGTH)?;
        tokens::words(name).pop().map(|last| &name[last])
    }

    /// What people call this type of block, which the manual may not print.
    fn type_words(&self) -> &'static [&'static str] {
        match self.r#type.as_str() {
            "section" => &["section", "paragraph"],
            "part_row" => &["part", "number"],
            _ => &[],
        }
    }
}
