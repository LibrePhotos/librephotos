use std::collections::HashMap;

use regex::Regex;
use serde::Deserialize;
use unicode_normalization::UnicodeNormalization;

const START_TOKEN: &str = "<|startoftext|>";
const END_TOKEN: &str = "<|endoftext|>";
const PAD_TOKEN_ID: u32 = 0;
const MAX_CHARS: usize = 1000;
const WORD_END: &str = "</w>";
const PIECES: &str = r"'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+";

#[derive(Deserialize)]
struct File {
    model: Model,
    #[serde(default)]
    added_tokens: Vec<Added>,
}

#[derive(Deserialize)]
struct Model {
    vocab: HashMap<String, u32>,
    merges: Vec<Merge>,
    #[serde(default)]
    end_of_word_suffix: Option<String>,
    #[serde(default)]
    unk_token: Option<String>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Merge {
    Joined(String),
    Pair(String, String),
}

#[derive(Deserialize)]
struct Added {
    id: u32,
    content: String,
    #[serde(default)]
    normalized: bool,
}

pub struct ClipTokenizer {
    vocab: HashMap<String, u32>,
    ranks: HashMap<(String, String), usize>,
    bytes: [char; 256],
    pieces: Regex,
    unk: Option<u32>,
    special: Vec<Added>,
    start: u32,
    end: u32,
}

fn normal(text: &str) -> String {
    text.nfc().flat_map(char::to_lowercase).collect()
}

fn byte_chars() -> [char; 256] {
    let mut table = ['\0'; 256];
    let mut extra = 0u32;
    for b in 0..=255u8 {
        let printable = matches!(b, b'!'..=b'~' | 0xA1..=0xAC | 0xAE..=0xFF);
        table[b as usize] = if printable {
            char::from(b)
        } else {
            let c = char::from_u32(256 + extra).unwrap_or('\0');
            extra += 1;
            c
        };
    }
    table
}

impl ClipTokenizer {
    pub fn parse(json: &str) -> Result<ClipTokenizer, String> {
        let file: File = serde_json::from_str(json).map_err(|e| e.to_string())?;
        if file.model.end_of_word_suffix.as_deref() != Some(WORD_END) {
            return Err("the tokenizer is not a CLIP tokenizer".into());
        }
        let mut ranks = HashMap::with_capacity(file.model.merges.len());
        for (rank, merge) in file.model.merges.into_iter().enumerate() {
            let pair = match merge {
                Merge::Pair(a, b) => (a, b),
                Merge::Joined(s) => {
                    let (a, b) = s.split_once(' ').ok_or("a merge is not a pair")?;
                    (a.to_string(), b.to_string())
                }
            };
            ranks.insert(pair, rank);
        }
        let unk = file
            .model
            .unk_token
            .as_ref()
            .and_then(|t| file.model.vocab.get(t).copied());
        let id = |token: &str| {
            let added = file.added_tokens.iter().find(|a| a.content == token);
            added
                .map(|a| a.id)
                .ok_or(format!("the tokenizer has no {token} token"))
        };
        let (start, end) = (id(START_TOKEN)?, id(END_TOKEN)?);
        let mut special = file.added_tokens;
        for added in special.iter_mut().filter(|a| a.normalized) {
            added.content = normal(&added.content);
        }
        Ok(ClipTokenizer {
            vocab: file.model.vocab,
            ranks,
            bytes: byte_chars(),
            pieces: Regex::new(PIECES).map_err(|e| e.to_string())?,
            unk,
            special,
            start,
            end,
        })
    }

    fn bpe(&self, word: &str) -> Vec<String> {
        let mut parts: Vec<String> = word.chars().map(String::from).collect();
        if let Some(last) = parts.last_mut() {
            last.push_str(WORD_END);
        }
        loop {
            let best = parts
                .windows(2)
                .enumerate()
                .filter_map(|(i, w)| {
                    self.ranks
                        .get(&(w[0].clone(), w[1].clone()))
                        .map(|&r| (r, i))
                })
                .min();
            let Some((_, at)) = best else {
                return parts;
            };
            let (a, b) = (parts[at].clone(), parts[at + 1].clone());
            let mut merged = Vec::with_capacity(parts.len() - 1);
            let mut i = 0;
            while i < parts.len() {
                if i + 1 < parts.len() && parts[i] == a && parts[i + 1] == b {
                    merged.push(format!("{a}{b}"));
                    i += 2;
                } else {
                    merged.push(parts[i].clone());
                    i += 1;
                }
            }
            parts = merged;
        }
    }

    fn split_special<'t>(&self, text: &'t str, normalized: bool) -> Vec<(&'t str, Option<u32>)> {
        let mut out = Vec::new();
        let mut rest = text;
        let next = |rest: &str| {
            self.special
                .iter()
                .filter(|a| a.normalized == normalized && !a.content.is_empty())
                .filter_map(|a| rest.find(&a.content).map(|at| (at, a)))
                .min_by_key(|(at, _)| *at)
        };
        while let Some((at, added)) = next(rest) {
            out.push((&rest[..at], Some(added.id)));
            rest = &rest[at + added.content.len()..];
        }
        out.push((rest, None));
        out
    }

    fn encode_plain(&self, text: &str, ids: &mut Vec<u32>) {
        for piece in self.pieces.find_iter(text) {
            let mapped: String = piece
                .as_str()
                .bytes()
                .map(|b| self.bytes[b as usize])
                .collect();
            for token in self.bpe(&mapped) {
                ids.extend(self.vocab.get(&token).copied().or(self.unk));
            }
        }
    }

    pub fn encode(&self, text: &str) -> Vec<u32> {
        let text = unescape_html(text);
        let mut ids = vec![self.start];
        for (raw, special) in self.split_special(&text, false) {
            let lowered = normal(raw);
            for (plain, inner) in self.split_special(&lowered, true) {
                self.encode_plain(plain, &mut ids);
                ids.extend(inner);
            }
            ids.extend(special);
        }
        ids.push(self.end);
        ids
    }

    pub fn lay_out(&self, text: &str, context: usize) -> Vec<i64> {
        let end = text
            .char_indices()
            .nth(MAX_CHARS)
            .map_or(text.len(), |(at, _)| at);
        let mut ids = self.encode(&text[..end]);
        if ids.len() > context {
            ids.truncate(context);
            if let Some(last) = ids.last_mut() {
                *last = self.end;
            }
        }
        ids.resize(context, PAD_TOKEN_ID);
        ids.into_iter().map(i64::from).collect()
    }
}

pub fn unescape_html(text: &str) -> String {
    let once = htmlize::unescape(text);
    htmlize::unescape(once).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    const TINY: &str = r#"{
        "added_tokens": [{"id": 9, "content": "<|startoftext|>", "normalized": true}, {"id": 10, "content": "<|endoftext|>"}],
        "model": {
            "end_of_word_suffix": "</w>",
            "unk_token": "<|endoftext|>",
            "vocab": {"d": 0, "o": 1, "g</w>": 2, "do": 3, "dog</w>": 4, "!</w>": 5, "<|endoftext|>": 10, "s</w>": 6, "'s</w>": 7, "'": 8},
            "merges": ["d o", "do g</w>", ["'", "s</w>"]]
        }
    }"#;

    #[derive(Deserialize)]
    struct Fixture {
        context: usize,
        tokenizer: serde_json::Value,
        cases: Vec<Case>,
    }

    #[derive(Deserialize)]
    struct Case {
        text: String,
        ids: Vec<i64>,
    }

    #[test]
    fn gives_the_servers_token_ids() {
        let mut fixture: Fixture =
            serde_json::from_str(include_str!("../../tests/clip-tokens/fixture.json")).unwrap();
        let vocab = &mut fixture.tokenizer["model"]["vocab"];
        let pairs: Vec<(String, u32)> = serde_json::from_value(vocab.take()).unwrap();
        *vocab = pairs.into_iter().collect();
        let t = ClipTokenizer::parse(&fixture.tokenizer.to_string()).unwrap();
        assert!(fixture.cases.len() > 50);
        for case in fixture.cases {
            let mut want = case.ids;
            want.resize(fixture.context, PAD_TOKEN_ID.into());
            assert_eq!(
                t.lay_out(&case.text, fixture.context),
                want,
                "{:?}",
                case.text
            );
        }
    }

    #[test]
    fn merges_by_rank_and_ends_words() {
        let t = ClipTokenizer::parse(TINY).unwrap();
        assert_eq!(t.encode("Dog!"), [9, 4, 5, 10]);
        assert_eq!(t.encode("dog's"), [9, 4, 7, 10]);
        assert_eq!(t.encode("  DOG \t dog  "), [9, 4, 4, 10]);
        assert_eq!(t.encode("dx"), [9, 0, 10, 10]);
    }

    #[test]
    fn pads_short_texts_and_keeps_the_end_of_long_ones() {
        let t = ClipTokenizer::parse(TINY).unwrap();
        assert_eq!(t.lay_out("dog", 5), [9, 4, 10, 0, 0]);
        assert_eq!(t.lay_out("dog dog dog", 5), [9, 4, 4, 4, 10]);
        assert_eq!(t.lay_out("dog dog dog dog", 5), [9, 4, 4, 4, 10]);
    }

    #[test]
    fn a_very_long_word_is_cut_before_it_is_merged() {
        let t = ClipTokenizer::parse(TINY).unwrap();
        let long = "ö".repeat(1_000_000);
        let cut: String = long.chars().take(MAX_CHARS).collect();
        let started = std::time::Instant::now();
        assert_eq!(t.lay_out(&long, 77), t.lay_out(&cut, 77));
        assert!(started.elapsed() < std::time::Duration::from_secs(2));
    }

    #[test]
    fn maps_every_byte_to_a_distinct_char() {
        let table = byte_chars();
        let distinct: std::collections::HashSet<char> = table.iter().copied().collect();
        assert_eq!(distinct.len(), 256);
        assert_eq!(table[b'a' as usize], 'a');
        assert_eq!(table[b' ' as usize], '\u{120}');
    }

    #[test]
    fn rejects_files_that_are_not_clip_tokenizers() {
        for (from, to) in [
            (r#""end_of_word_suffix": "</w>","#, ""),
            ("<|startoftext|>", "<start>"),
            (r#""d o""#, r#""do""#),
        ] {
            assert!(
                ClipTokenizer::parse(&TINY.replace(from, to)).is_err(),
                "{from}"
            );
        }
    }

    #[test]
    fn html_entities_are_unescaped_twice() {
        assert_eq!(unescape_html("fish &amp;amp; chips"), "fish & chips");
        assert_eq!(
            unescape_html("a &lt;b&gt; &#39;c&#x27; & d &unknown;"),
            "a <b> 'c' & d &unknown;"
        );
    }
}
