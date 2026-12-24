use std::collections::BTreeSet;

/// Upper-cases and drops punctuation, so "88-21210" and "8821210" match.
pub fn normalize(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

/// Finds the part numbers, section numbers and codes in a text: every word that
/// has a digit, whole and split at its punctuation.
pub fn extract(text: &str) -> BTreeSet<String> {
    let mut found = BTreeSet::new();
    for word in text.split_whitespace() {
        add(&mut found, word);
        for piece in word.split(|c: char| !c.is_ascii_alphanumeric()) {
            add(&mut found, piece);
        }
    }
    found
}

fn add(found: &mut BTreeSet<String>, word: &str) {
    let id = normalize(word);
    if (3..=64).contains(&id.len()) && id.bytes().any(|b| b.is_ascii_digit()) {
        found.insert(id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_whole_and_split_identifiers() {
        let found = extract("CABLE, battery (88-21210) NSN 6150-01-414-9801, qty 2");
        for id in ["8821210", "21210", "6150014149801", "6150", "9801"] {
            assert!(found.contains(id), "{id} missing from {found:?}");
        }
        assert!(!found.contains("CABLE"));
        assert!(!found.contains("2"));
    }
}
