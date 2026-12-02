use std::io::Read;

use crate::jpegmeta::Tiff;

const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

const CARRIED: [&[u8; 4]; 11] = [
    b"iCCP", b"sRGB", b"gAMA", b"cHRM", b"cICP", b"mDCV", b"cLLI", b"eXIf", b"tEXt", b"zTXt",
    b"iTXt",
];

const XMP_KEYWORD: &[u8] = b"XML:com.adobe.xmp";

pub struct Chunk<'a> {
    pub kind: [u8; 4],
    pub data: &'a [u8],
    pub raw: &'a [u8],
}

pub fn chunks(png: &[u8]) -> Option<Vec<Chunk<'_>>> {
    let mut rest = png.strip_prefix(SIGNATURE)?;
    let mut out = Vec::new();
    while !rest.is_empty() {
        let len = u32::from_be_bytes(rest.get(..4)?.try_into().ok()?) as usize;
        let raw = rest.get(..len.checked_add(12)?)?;
        out.push(Chunk {
            kind: raw[4..8].try_into().ok()?,
            data: &raw[8..8 + len],
            raw,
        });
        rest = &rest[raw.len()..];
    }
    Some(out)
}

pub fn is_animated(png: &[u8]) -> bool {
    chunks(png).is_some_and(|all| {
        all.iter()
            .take_while(|c| &c.kind != b"IDAT")
            .any(|c| &c.kind == b"acTL")
    })
}

pub fn chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
    let mut crc = crc32fast::Hasher::new();
    crc.update(kind);
    crc.update(data);
    let mut out = Vec::with_capacity(data.len() + 12);
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    out.extend_from_slice(kind);
    out.extend_from_slice(data);
    out.extend_from_slice(&crc.finalize().to_be_bytes());
    out
}

fn upright_exif(data: &[u8]) -> Vec<u8> {
    let mut out = data.to_vec();
    if let Some(t) = Tiff::new(data)
        && let Some((_, at)) = t.orientation()
        && let Some(slot) = out.get_mut(at..at + 2)
    {
        slot.copy_from_slice(&if t.le {
            1u16.to_le_bytes()
        } else {
            1u16.to_be_bytes()
        });
    }
    out
}

const TIFF_NS: &[u8] = b"http://ns.adobe.com/tiff/1.0/";

fn is_name_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.' | b':') || b >= 0x80
}

fn tiff_prefixes(text: &[u8]) -> Vec<Vec<u8>> {
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(i) = find(&text[from..], TIFF_NS) {
        let at = from + i;
        from = at + TIFF_NS.len();
        if at == 0 || !matches!(text[at - 1], b'"' | b'\'') {
            continue;
        }
        let mut end = at - 1;
        while end > 0 && matches!(text[end - 1], b' ' | b'\t' | b'\r' | b'\n') {
            end -= 1;
        }
        if end > 0 && text[end - 1] == b'=' {
            end -= 1;
            while end > 0 && matches!(text[end - 1], b' ' | b'\t' | b'\r' | b'\n') {
                end -= 1;
            }
            let mut start = end;
            while start > 0 && is_name_byte(text[start - 1]) {
                start -= 1;
            }
            if let Some(prefix) = text[start..end].strip_prefix(b"xmlns:")
                && !prefix.is_empty()
            {
                out.push(prefix.to_vec());
            }
        }
    }
    if out.is_empty() {
        out.push(b"tiff".to_vec());
    }
    out
}

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

fn upright_xmp_text(text: &mut [u8]) -> bool {
    let mut changed = false;
    for prefix in tiff_prefixes(text) {
        let attr = [&prefix[..], b":Orientation=\""].concat();
        let elem = [b"<", &prefix[..], b":Orientation>"].concat();
        for (pat, bounded) in [(attr, true), (elem, false)] {
            let mut from = 0;
            while let Some(i) = find(&text[from..], &pat) {
                let start = from + i;
                let at = start + pat.len();
                let own = !bounded || start == 0 || !is_name_byte(text[start - 1]);
                if own
                    && text.get(at).is_some_and(|c| c.is_ascii_digit())
                    && !text.get(at + 1).is_some_and(|c| c.is_ascii_digit())
                    && text[at] != b'1'
                {
                    text[at] = b'1';
                    changed = true;
                }
                from = at;
            }
        }
    }
    changed
}

fn upright_xmp(data: &[u8]) -> Option<Vec<u8>> {
    let key_end = data.iter().position(|&b| b == 0)?;
    if data.get(..key_end)? != XMP_KEYWORD {
        return None;
    }
    let compressed = *data.get(key_end + 1)? == 1;
    let lang_at = key_end + 3;
    let lang_end = lang_at + data.get(lang_at..)?.iter().position(|&b| b == 0)?;
    let text_at = lang_end + 1 + data.get(lang_end + 1..)?.iter().position(|&b| b == 0)? + 1;
    let stored = data.get(text_at..)?;
    let mut text = if compressed {
        let mut plain = Vec::new();
        flate2::read::ZlibDecoder::new(stored)
            .read_to_end(&mut plain)
            .ok()?;
        plain
    } else {
        stored.to_vec()
    };
    if !upright_xmp_text(&mut text) {
        return None;
    }
    let mut out = data.get(..=key_end)?.to_vec();
    out.extend_from_slice(&[0, 0]);
    out.extend_from_slice(data.get(lang_at..text_at)?);
    out.extend_from_slice(&text);
    Some(out)
}

fn turned_phys(data: &[u8]) -> Option<Vec<u8>> {
    (data.len() == 9).then(|| [&data[4..8], &data[0..4], &data[8..]].concat())
}

pub fn carry_metadata(original: &[u8], encoded: &[u8], axes_swapped: bool) -> Option<Vec<u8>> {
    let from = chunks(original)?;
    let into = chunks(encoded)?;
    let (ihdr, rest) = into.split_first()?;
    if &ihdr.kind != b"IHDR" {
        return None;
    }
    let mut out = SIGNATURE.to_vec();
    out.extend_from_slice(ihdr.raw);
    for c in from
        .iter()
        .filter(|c| !rest.iter().any(|r| r.kind == c.kind))
    {
        match &c.kind {
            b"eXIf" => out.extend(chunk(b"eXIf", &upright_exif(c.data))),
            b"iTXt" => match upright_xmp(c.data) {
                Some(d) => out.extend(chunk(b"iTXt", &d)),
                None => out.extend_from_slice(c.raw),
            },
            b"pHYs" if axes_swapped => {
                if let Some(d) = turned_phys(c.data) {
                    out.extend(chunk(b"pHYs", &d));
                }
            }
            b"pHYs" => out.extend_from_slice(c.raw),
            k if CARRIED.contains(&k) => out.extend_from_slice(c.raw),
            _ => {}
        }
    }
    for c in rest {
        out.extend_from_slice(c.raw);
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_short_or_malformed_xmp_chunk_is_copied_as_it_is() {
        for data in [
            &b"XML:com.adobe.xmp\0"[..],
            b"XML:com.adobe.xmp\0\0",
            b"XML:com.adobe.xmp\0\0\0",
            b"XML:com.adobe.xmp\0\0\0en",
            b"XML:com.adobe.xmp\0\0\0\0",
            b"XML:com.adobe.xmp\0\x01\0\0\0not zlib tiff:Orientation=\"6\"",
            b"XML:com.adobe.xmp",
            b"",
        ] {
            assert_eq!(upright_xmp(data), None, "{data:?}");
        }
    }

    fn upright(text: &str) -> String {
        let mut bytes = text.as_bytes().to_vec();
        upright_xmp_text(&mut bytes);
        String::from_utf8(bytes).unwrap()
    }

    #[test]
    fn only_the_tiff_namespace_orientation_is_reset() {
        assert_eq!(
            upright(
                r#"<rdf:Description tiff:Orientation="6" mytiff:Orientation="6" x.tiff:Orientation="6"/>"#
            ),
            r#"<rdf:Description tiff:Orientation="1" mytiff:Orientation="6" x.tiff:Orientation="6"/>"#
        );
        assert_eq!(
            upright(
                "<tiff:Orientation>8</tiff:Orientation><mytiff:Orientation>8</mytiff:Orientation>"
            ),
            "<tiff:Orientation>1</tiff:Orientation><mytiff:Orientation>8</mytiff:Orientation>"
        );
        assert_eq!(
            upright(
                r#"<x xmlns:t = "http://ns.adobe.com/tiff/1.0/" xmlns:tiff="urn:other"><d t:Orientation="6" tiff:Orientation="6"/></x>"#
            ),
            r#"<x xmlns:t = "http://ns.adobe.com/tiff/1.0/" xmlns:tiff="urn:other"><d t:Orientation="1" tiff:Orientation="6"/></x>"#
        );
        assert_eq!(
            upright(
                r#"<x xmlns:exifTiff='http://ns.adobe.com/tiff/1.0/' exifTiff:Orientation="3"/>"#
            ),
            r#"<x xmlns:exifTiff='http://ns.adobe.com/tiff/1.0/' exifTiff:Orientation="1"/>"#
        );
        assert_eq!(
            upright(r#"tiff:Orientation="6""#),
            r#"tiff:Orientation="1""#
        );
        assert_eq!(
            upright(r#"<d tiff:Orientation="16"/>"#),
            r#"<d tiff:Orientation="16"/>"#
        );
    }
}
