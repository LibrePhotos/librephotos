use crate::jpegmeta::Tiff;

const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

const CARRIED: [&[u8; 4]; 11] = [
    b"iCCP", b"sRGB", b"gAMA", b"cHRM", b"cICP", b"mDCV", b"cLLI", b"eXIf", b"tEXt", b"zTXt",
    b"iTXt",
];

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

fn turned_phys(data: &[u8]) -> Option<Vec<u8>> {
    (data.len() == 9).then(|| [&data[4..8], &data[0..4], &data[8..]].concat())
}

pub fn carry_metadata(original: &[u8], encoded: &[u8]) -> Option<Vec<u8>> {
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
            b"pHYs" => {
                if let Some(d) = turned_phys(c.data) {
                    out.extend(chunk(b"pHYs", &d));
                }
            }
            k if CARRIED.contains(&k) => out.extend_from_slice(c.raw),
            _ => {}
        }
    }
    for c in rest {
        out.extend_from_slice(c.raw);
    }
    Some(out)
}
