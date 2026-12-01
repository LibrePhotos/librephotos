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

fn upright_xmp_text(text: &mut [u8]) -> bool {
    let mut changed = false;
    for pat in [&b"tiff:Orientation=\""[..], &b"<tiff:Orientation>"[..]] {
        let mut from = 0;
        while let Some(i) = text[from..].windows(pat.len()).position(|w| w == pat) {
            let at = from + i + pat.len();
            if text.get(at).is_some_and(|c| c.is_ascii_digit())
                && !text.get(at + 1).is_some_and(|c| c.is_ascii_digit())
                && text[at] != b'1'
            {
                text[at] = b'1';
                changed = true;
            }
            from = at;
        }
    }
    changed
}

fn upright_xmp(data: &[u8]) -> Option<Vec<u8>> {
    let key_end = data.iter().position(|&b| b == 0)?;
    if &data[..key_end] != XMP_KEYWORD {
        return None;
    }
    let compressed = *data.get(key_end + 1)? == 1;
    let lang_end = key_end + 3 + data[key_end + 3..].iter().position(|&b| b == 0)?;
    let text_at = lang_end + 1 + data[lang_end + 1..].iter().position(|&b| b == 0)? + 1;
    let mut text = if compressed {
        let mut plain = Vec::new();
        flate2::read::ZlibDecoder::new(&data[text_at..])
            .read_to_end(&mut plain)
            .ok()?;
        plain
    } else {
        data[text_at..].to_vec()
    };
    if !upright_xmp_text(&mut text) {
        return None;
    }
    let mut out = data[..key_end + 1].to_vec();
    out.extend_from_slice(&[0, 0]);
    out.extend_from_slice(&data[key_end + 3..text_at]);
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
