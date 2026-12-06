use std::collections::HashSet;

const NS_TIFF: &[u8] = b"http://ns.adobe.com/tiff/1.0/";
const PROPERTY: &[u8] = b":Orientation";
const MAX_PREFIX: usize = 64;

fn is_name_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.' | b':') || b >= 0x80
}

fn is_space(b: &u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\r' | b'\n')
}

fn skip_spaces(text: &[u8], at: usize) -> usize {
    at + text[at..].iter().take_while(|b| is_space(b)).count()
}

fn back_over_spaces(text: &[u8], end: usize) -> usize {
    end - text[..end].iter().rev().take_while(|b| is_space(b)).count()
}

fn name_before(text: &[u8], end: usize) -> Option<&[u8]> {
    let len = text[..end]
        .iter()
        .rev()
        .take(MAX_PREFIX + 1)
        .take_while(|b| is_name_byte(**b))
        .count();
    (1..=MAX_PREFIX)
        .contains(&len)
        .then(|| &text[end - len..end])
}

fn occurrences<'a>(text: &'a [u8], needle: &'a [u8]) -> impl Iterator<Item = usize> + 'a {
    text.windows(needle.len())
        .enumerate()
        .filter(move |(_, w)| *w == needle)
        .map(|(i, _)| i)
}

fn declared_prefix(text: &[u8], uri_at: usize) -> Option<&[u8]> {
    let quote = uri_at.checked_sub(1)?;
    let end = text.get(uri_at + NS_TIFF.len())?;
    if !matches!(text[quote], b'"' | b'\'') || *end != text[quote] {
        return None;
    }
    let equals = back_over_spaces(text, quote).checked_sub(1)?;
    if text[equals] != b'=' {
        return None;
    }
    name_before(text, back_over_spaces(text, equals))?.strip_prefix(b"xmlns:")
}

fn one_digit(text: &[u8], at: usize, close: u8) -> Option<usize> {
    let digit = skip_spaces(text, at);
    let end = skip_spaces(text, digit + usize::from(text.get(digit)?.is_ascii_digit()));
    (end > digit && text.get(end) == Some(&close)).then_some(digit)
}

fn value_digit(text: &[u8], start: usize, name_end: usize) -> Option<usize> {
    let after = skip_spaces(text, name_end);
    match start.checked_sub(1).map(|i| text[i]) {
        Some(b'<') => (text.get(after) == Some(&b'>'))
            .then(|| one_digit(text, after + 1, b'<'))
            .flatten(),
        before if before.is_none_or(|b| is_space(&b)) => {
            if text.get(after) != Some(&b'=') {
                return None;
            }
            let quote = skip_spaces(text, after + 1);
            match text.get(quote) {
                Some(q @ (b'"' | b'\'')) => one_digit(text, quote + 1, *q),
                _ => None,
            }
        }
        _ => None,
    }
}

pub fn orientation_digits(text: &[u8]) -> Vec<usize> {
    let mut prefixes: HashSet<&[u8]> = occurrences(text, NS_TIFF)
        .filter_map(|at| declared_prefix(text, at))
        .collect();
    if prefixes.is_empty() {
        prefixes.insert(b"tiff");
    }
    occurrences(text, PROPERTY)
        .filter_map(|colon| {
            let prefix = name_before(text, colon).filter(|p| prefixes.contains(p))?;
            value_digit(text, colon - prefix.len(), colon + PROPERTY.len())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn upright(text: &str) -> String {
        let mut bytes = text.as_bytes().to_vec();
        for at in orientation_digits(text.as_bytes()) {
            bytes[at] = b'1';
        }
        String::from_utf8(bytes).unwrap()
    }

    #[test]
    fn finds_attributes_and_elements_in_every_spelling() {
        for (text, want) in [
            (r#"tiff:Orientation="6""#, r#"tiff:Orientation="1""#),
            ("<d tiff:Orientation='6'/>", "<d tiff:Orientation='1'/>"),
            (
                "<d\n tiff:Orientation = \"6\"/>",
                "<d\n tiff:Orientation = \"1\"/>",
            ),
            (
                "<d tiff:Orientation\t=\n' 6 '/>",
                "<d tiff:Orientation\t=\n' 1 '/>",
            ),
            (
                "<tiff:Orientation>8</tiff:Orientation>",
                "<tiff:Orientation>1</tiff:Orientation>",
            ),
            (
                "<tiff:Orientation >\n 8 \n</tiff:Orientation>",
                "<tiff:Orientation >\n 1 \n</tiff:Orientation>",
            ),
            (
                r#"<a tiff:Orientation="6"/><b tiff:Orientation='8'/>"#,
                r#"<a tiff:Orientation="1"/><b tiff:Orientation='1'/>"#,
            ),
        ] {
            assert_eq!(upright(text), want);
        }
    }

    #[test]
    fn leaves_other_names_and_values_alone() {
        for text in [
            r#"<d mytiff:Orientation="6" x.tiff:Orientation="6" a:tiff:Orientation="6"/>"#,
            "<mytiff:Orientation>8</mytiff:Orientation>",
            r#"<d tiff:OrientationX="6" tiff:Orientation2="6"/>"#,
            r#"<d tiff:Orientation="16" tiff:Orientation="" tiff:Orientation="x"/>"#,
            "<d tiff:Orientation=\"6'/>",
            "<tiff:Orientation>12</tiff:Orientation>",
            "<d tiff:Orientation",
            "<d tiff:Orientation=",
            "<d tiff:Orientation=\"",
            "<d tiff:Orientation=\"6",
            "<tiff:Orientation>",
            "<tiff:Orientation>6",
            ":Orientation=\"6\"",
            "",
        ] {
            assert_eq!(upright(text), text);
        }
        let long = format!(r#"<d {}:Orientation="6"/>"#, "tiff".repeat(MAX_PREFIX));
        assert_eq!(upright(&long), long);
    }

    #[test]
    fn follows_the_prefixes_bound_to_the_tiff_namespace() {
        assert_eq!(
            upright(
                r#"<x xmlns:t = "http://ns.adobe.com/tiff/1.0/" xmlns:tiff="urn:other"><d t:Orientation="6" tiff:Orientation="6"/></x>"#
            ),
            r#"<x xmlns:t = "http://ns.adobe.com/tiff/1.0/" xmlns:tiff="urn:other"><d t:Orientation="1" tiff:Orientation="6"/></x>"#
        );
        assert_eq!(
            upright(
                "<x xmlns:exifTiff='http://ns.adobe.com/tiff/1.0/' exifTiff:Orientation=\"3\"/>"
            ),
            "<x xmlns:exifTiff='http://ns.adobe.com/tiff/1.0/' exifTiff:Orientation=\"1\"/>"
        );
        assert_eq!(
            upright("http://ns.adobe.com/tiff/1.0/ tiff:Orientation='6'"),
            "http://ns.adobe.com/tiff/1.0/ tiff:Orientation='1'"
        );
    }
}
