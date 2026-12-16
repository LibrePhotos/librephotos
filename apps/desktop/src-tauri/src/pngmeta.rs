use std::io::Read;

use crate::jpegmeta::Tiff;
use crate::xmp::orientation::orientation_digits;

const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

const CARRIED: [&[u8; 4]; 11] = [
    b"iCCP", b"sRGB", b"gAMA", b"cHRM", b"cICP", b"mDCV", b"cLLI", b"eXIf", b"tEXt", b"zTXt",
    b"iTXt",
];

const XMP_KEYWORD: &[u8] = b"XML:com.adobe.xmp";

const MAX_XMP: u64 = 8 << 20;

pub const XMP_TOO_LARGE: &str =
    "this PNG's XMP metadata is too large to update, so it would be shown turned twice";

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

#[derive(Debug, PartialEq, Eq)]
enum Xmp {
    Keep,
    Upright(Vec<u8>),
    TooLarge,
}

fn read_capped(source: impl Read, cap: u64) -> std::io::Result<Option<Vec<u8>>> {
    let mut out = Vec::new();
    source.take(cap + 1).read_to_end(&mut out)?;
    Ok((out.len() as u64 <= cap).then_some(out))
}

fn upright_xmp(data: &[u8], left: &mut u64) -> Xmp {
    xmp_parts(data).map_or(Xmp::Keep, |(head, stored, compressed)| {
        let mut text = if compressed {
            match read_capped(flate2::read::ZlibDecoder::new(stored), *left) {
                Ok(Some(text)) => {
                    *left -= text.len() as u64;
                    text
                }
                Ok(None) => return Xmp::TooLarge,
                Err(_) => return Xmp::Keep,
            }
        } else {
            stored.to_vec()
        };
        let turned: Vec<usize> = orientation_digits(&text)
            .into_iter()
            .filter(|at| text[*at] != b'1')
            .collect();
        if turned.is_empty() {
            return Xmp::Keep;
        }
        for at in turned {
            text[at] = b'1';
        }
        Xmp::Upright([XMP_KEYWORD, &[0, 0, 0], head, &text].concat())
    })
}

fn xmp_parts(data: &[u8]) -> Option<(&[u8], &[u8], bool)> {
    let rest = data.strip_prefix(XMP_KEYWORD)?.strip_prefix(&[0])?;
    let compressed = *rest.first()? == 1;
    let rest = rest.get(2..)?;
    let lang = rest.iter().position(|&b| b == 0)? + 1;
    let text = lang + rest.get(lang..)?.iter().position(|&b| b == 0)? + 1;
    Some((rest.get(..text)?, rest.get(text..)?, compressed))
}

fn turned_phys(data: &[u8]) -> Option<Vec<u8>> {
    (data.len() == 9).then(|| [&data[4..8], &data[0..4], &data[8..]].concat())
}

pub fn carry_metadata(
    original: &[u8],
    encoded: &[u8],
    axes_swapped: bool,
) -> Result<Vec<u8>, String> {
    const BROKEN: &str = "the PNG could not be re-encoded";
    let from = chunks(original).ok_or(BROKEN)?;
    let into = chunks(encoded).ok_or(BROKEN)?;
    let (ihdr, rest) = into.split_first().ok_or(BROKEN)?;
    if &ihdr.kind != b"IHDR" {
        return Err(BROKEN.into());
    }
    let mut out = SIGNATURE.to_vec();
    out.extend_from_slice(ihdr.raw);
    let mut xmp_left = MAX_XMP;
    for c in from
        .iter()
        .filter(|c| !rest.iter().any(|r| r.kind == c.kind))
    {
        match &c.kind {
            b"eXIf" => out.extend(chunk(b"eXIf", &upright_exif(c.data))),
            b"iTXt" => match upright_xmp(c.data, &mut xmp_left) {
                Xmp::Keep => out.extend_from_slice(c.raw),
                Xmp::Upright(d) => out.extend(chunk(b"iTXt", &d)),
                Xmp::TooLarge => return Err(XMP_TOO_LARGE.into()),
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
    Ok(out)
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
            assert_eq!(upright_xmp(data, &mut { MAX_XMP }), Xmp::Keep, "{data:?}");
        }
    }

    fn compressed_xmp(len: u64) -> Vec<u8> {
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast());
        let packet = b"<d tiff:Orientation=\"6\"/>";
        std::io::Write::write_all(&mut z, packet).unwrap();
        std::io::copy(
            &mut std::io::repeat(b' ').take(len - packet.len() as u64),
            &mut z,
        )
        .unwrap();
        [XMP_KEYWORD, &[0, 1, 0, 0, 0], &z.finish().unwrap()].concat()
    }

    #[test]
    fn stops_reading_one_byte_past_the_limit() {
        struct Broken;
        impl Read for Broken {
            fn read(&mut self, _: &mut [u8]) -> std::io::Result<usize> {
                Err(std::io::Error::other("read past the limit"))
            }
        }
        let endless = std::io::repeat(b' ').take(MAX_XMP + 1).chain(Broken);
        assert_eq!(read_capped(endless, MAX_XMP).unwrap(), None);
        let within = std::io::repeat(b' ').take(MAX_XMP);
        assert_eq!(
            read_capped(within, MAX_XMP)
                .unwrap()
                .map(|b| b.len() as u64),
            Some(MAX_XMP)
        );
    }

    #[test]
    fn inflates_a_compressed_packet_up_to_the_limit_only() {
        let Xmp::Upright(d) = upright_xmp(&compressed_xmp(MAX_XMP), &mut { MAX_XMP }) else {
            panic!("a packet at the limit is updated");
        };
        assert_eq!(d.len() as u64, MAX_XMP + XMP_KEYWORD.len() as u64 + 5);
        assert!(d.starts_with(b"XML:com.adobe.xmp\0\0\0\0\0<d tiff:Orientation=\"1\"/>"));
        for len in [MAX_XMP + 1, MAX_XMP * 8] {
            assert_eq!(
                upright_xmp(&compressed_xmp(len), &mut { MAX_XMP }),
                Xmp::TooLarge
            );
        }
    }

    fn png_of(chunks: &[Vec<u8>]) -> Vec<u8> {
        let ihdr = chunk(b"IHDR", &[0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
        let tail = [chunk(b"IDAT", b"pixels"), chunk(b"IEND", b"")];
        [&[SIGNATURE.to_vec(), ihdr][..], chunks, &tail[..]]
            .concat()
            .concat()
    }

    #[test]
    fn the_inflate_limit_is_for_the_whole_file() {
        let encoded = png_of(&[]);
        let two_of = |len: u64| {
            let xmp = chunk(b"iTXt", &compressed_xmp(len));
            png_of(&[xmp.clone(), xmp])
        };
        let half = MAX_XMP / 2;
        assert!(carry_metadata(&two_of(half), &encoded, false).is_ok());
        assert_eq!(
            carry_metadata(&two_of(half + 1), &encoded, false),
            Err(XMP_TOO_LARGE.to_string())
        );
    }
}
