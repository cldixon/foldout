//! Splits text into words, and words into the terms that are searched for.

use std::{collections::BTreeSet, ops::Range};

use rust_stemmers::{Algorithm, Stemmer};

/// Words that say nothing about what a question is about.
const STOP_WORDS: &str = "a an and any are as at be been being by can could did do does for from \
    had has have how i if in into is it its me my of on or our shall should so than that the \
    their them then there these they this those to us was we were what when where which who why \
    will with would you your can't doesn't don't isn't won't";

/// What finding a part of a code counts, next to a word.
const PART_WEIGHT: f32 = 0.3;

/// Marks a word that the manual cuts short.
const CUT: char = '…';

/// Words with the same meaning, already stemmed: what people say, then what
/// manuals print.
const SYNONYMS: [(&str, &str); 5] = [
    ("megger", "megohmmet"),
    ("tagout", "tag"),
    ("gaug", "gage"),
    ("genset", "generat"),
    ("up", "uninterrupt"),
];

pub struct Tokenizer(Stemmer);

/// A term to look for, and how much finding it counts next to the word itself.
#[derive(Debug, PartialEq)]
pub struct Variant {
    pub term: String,
    pub weight: f32,
}

impl Tokenizer {
    pub fn new() -> Self {
        Self(Stemmer::create(Algorithm::English))
    }

    /// The terms that a printed word is found by. A code such as MS25036-153 has
    /// three kinds: as printed, without punctuation, and its parts.
    pub fn terms(&self, word: &str) -> BTreeSet<String> {
        self.forms(word).into_iter().map(|v| v.term).collect()
    }

    /// The term for a word that the manual cuts short, as in "CABLE ASSEMBLY,BATT".
    pub fn cut_term(word: &str) -> String {
        format!("{}{CUT}", word.to_lowercase())
    }

    /// What to look for when someone types this word.
    pub fn variants(&self, word: &str) -> Vec<Variant> {
        let mut variants = self.forms(word);
        // Half the parts in a catalog can start with "88-", so finding only that
        // is not finding 88-21210.
        if word.contains(|c: char| !c.is_alphanumeric()) {
            variants.retain(|v| v.weight > PART_WEIGHT || v.term.len() > 2);
        }
        let lower = word.to_lowercase();
        if lower.chars().all(char::is_alphabetic) {
            let stem = self.0.stem(&lower);
            for (a, b) in SYNONYMS {
                for (from, to) in [(a, b), (b, a)] {
                    if stem == from {
                        variants.push(Variant::new(to, 0.8));
                    }
                }
            }
            variants.extend(
                lower
                    .char_indices()
                    .skip(3)
                    .map(|(end, _)| Variant::new(Self::cut_term(&lower[..end]), 0.7)),
            );
        }
        variants
    }

    fn forms(&self, word: &str) -> Vec<Variant> {
        let word = word.to_lowercase().replace('’', "'");
        let pieces: Vec<&str> = word
            .split(|c: char| !c.is_alphanumeric() && c != '\'')
            .collect();
        let joined = pieces.concat();
        if !word.contains(|c: char| c.is_ascii_digit()) {
            let mut forms: Vec<Variant> = pieces
                .iter()
                .map(|p| Variant::new(self.0.stem(p), 1.0))
                .collect();
            // "start-up" is also "startup".
            if word.contains('-') {
                forms.push(Variant::new(self.0.stem(&joined), 1.0));
            }
            return forms;
        }
        let mut forms = vec![Variant::new(word.as_str(), 1.5)];
        if joined != word {
            forms.push(Variant::new(joined.as_str(), 1.5 * 0.9));
        }
        for piece in pieces.iter().flat_map(|p| letters_and_digits(p)) {
            let counts = piece.len() > 1 || piece.contains(|c: char| c.is_ascii_digit());
            if counts && forms.iter().all(|f| f.term != piece) {
                forms.push(Variant::new(piece, PART_WEIGHT));
            }
        }
        forms
    }
}

impl Variant {
    fn new(term: impl Into<String>, weight: f32) -> Self {
        Self {
            term: term.into(),
            weight,
        }
    }
}

pub fn is_stop_word(word: &str) -> bool {
    let word = word.to_lowercase().replace('’', "'");
    STOP_WORDS.split_whitespace().any(|stop| stop == word)
}

/// Where each word is in the text. Punctuation inside a word stays when it can be
/// part of a code or a compound, so "88-21210" and "1,000" are one word each, and
/// "CABLE,ELECTRICAL....1" is three.
pub fn words(text: &str) -> Vec<Range<usize>> {
    let mut words: Vec<Range<usize>> = Vec::new();
    let mut start = None;
    let mut before = ' ';
    let mut chars = text.char_indices().peekable();
    while let Some((at, c)) = chars.next() {
        let next = chars.peek().map_or(' ', |(_, next)| *next);
        let inside = c.is_alphanumeric()
            || match c {
                '-' | '/' | '.' | '\'' | '’' => {
                    before.is_alphanumeric() && next.is_alphanumeric()
                }
                ',' => before.is_ascii_digit() && next.is_ascii_digit(),
                _ => false,
            };
        match start {
            None if inside => start = Some(at),
            Some(from) if !inside => {
                words.push(from..at);
                start = None;
            }
            _ => {}
        }
        before = c;
    }
    words.extend(start.map(|from| from..text.len()));
    words
}

/// "60kw" is "60" and "kw".
fn letters_and_digits(piece: &str) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut from = 0;
    let kinds: Vec<(usize, bool)> = piece
        .char_indices()
        .map(|(at, c)| (at, c.is_ascii_digit()))
        .collect();
    for pair in kinds.windows(2) {
        if pair[0].1 != pair[1].1 {
            parts.push(&piece[from..pair[1].0]);
            from = pair[1].0;
        }
    }
    parts.push(&piece[from..]);
    parts
}

#[cfg(test)]
mod tests {
    use super::*;

    fn split(text: &str) -> Vec<&str> {
        words(text).into_iter().map(|w| &text[w]).collect()
    }

    #[test]
    fn keeps_codes_whole() {
        assert_eq!(
            split("30554 96-23561 CABLE ASSEMBLY,BATT....1 (see 20-2e(2)), 1,000 V."),
            [
                "30554", "96-23561", "CABLE", "ASSEMBLY", "BATT", "1", "see", "20-2e", "2",
                "1,000", "V"
            ]
        );
        assert_eq!(
            split("the unit’s start-up –"),
            ["the", "unit’s", "start-up"]
        );
    }

    #[test]
    fn finds_a_code_three_ways() {
        let terms = Tokenizer::new().terms("MS25036-153");
        for term in ["ms25036-153", "ms25036153", "25036", "153"] {
            assert!(terms.contains(term), "{term} missing from {terms:?}");
        }
    }

    #[test]
    fn ignores_short_parts_of_a_typed_code() {
        let terms = |typed| -> Vec<String> {
            let variants = Tokenizer::new().variants(typed);
            variants.into_iter().map(|v| v.term).collect()
        };
        assert_eq!(terms("88-21210"), ["88-21210", "8821210", "21210"]);
        assert_eq!(terms("60kW"), ["60kw", "60", "kw"]);
    }

    #[test]
    fn typed_words_meet_printed_ones() {
        let tokenizer = Tokenizer::new();
        let meets = |typed: &str, printed: BTreeSet<String>| {
            let variants = tokenizer.variants(typed);
            assert!(
                variants.iter().any(|v| printed.contains(&v.term)),
                "{typed} does not find {printed:?}"
            );
        };
        meets("batteries", tokenizer.terms("BATTERY"));
        meets("battery", [Tokenizer::cut_term("BATT")].into());
        meets("MEP816B", tokenizer.terms("MEP-816B"));
        meets("startup", tokenizer.terms("start-up"));
        meets("60kW", tokenizer.terms("60"));
        meets("megger", tokenizer.terms("megohmmeter"));
    }
}
