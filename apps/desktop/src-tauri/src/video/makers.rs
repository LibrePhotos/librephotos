use jiff::tz::TimeZone;

use super::Camera;
use super::source::{be16, be32, clean_text, le16, le32};
use super::when::{self, When};
use crate::jpegmeta;

const KNOWN: [&[u8; 4]; 15] = [
    b"TAGS", b"NCDT", b"PANA", b"LEIC", b"CNMN", b"mdln", b"@sec", b"GPMF", b"FIRM", b"SIGM",
    b"RMKN", b"manu", b"modl", b"date", b"CAME",
];

pub fn knows(kind: &[u8; 4]) -> bool {
    KNOWN.contains(&kind)
}

pub fn exif_of_jpeg(data: &[u8]) -> Option<Vec<u8>> {
    const ID: &[u8] = b"Exif\0\0";
    jpegmeta::segments(data)?
        .into_iter()
        .filter(|s| s.marker == 0xE1)
        .find_map(|s| data.get(s.payload)?.strip_prefix(ID).map(<[u8]>::to_vec))
}

pub fn as_sub_directory(mut tiff: Vec<u8>, pointer: u16) -> Option<Vec<u8>> {
    let little = jpegmeta::Tiff::new(&tiff)?.le;
    let directory: [u8; 4] = tiff.get(4..8)?.try_into().ok()?;
    if tiff.len() % 2 == 1 {
        tiff.push(0);
    }
    let at = u32::try_from(tiff.len()).ok()?;
    let short = |v: u16| {
        if little {
            v.to_le_bytes()
        } else {
            v.to_be_bytes()
        }
    };
    let long = |v: u32| {
        if little {
            v.to_le_bytes()
        } else {
            v.to_be_bytes()
        }
    };
    tiff[4..8].copy_from_slice(&long(at));
    tiff.extend(short(1));
    tiff.extend(short(pointer));
    tiff.extend(short(4));
    tiff.extend(long(1));
    tiff.extend(directory);
    tiff.extend(long(0));
    Some(tiff)
}

fn text_at(block: &[u8], at: usize, max: usize) -> Option<String> {
    let rest = block.get(at..)?;
    clean_text(&rest[..rest.len().min(max)])
}

fn ratio(numerator: u32, denominator: u32) -> Option<f64> {
    (numerator > 0 && denominator > 0).then(|| f64::from(numerator) / f64::from(denominator))
}

struct Layout {
    starts: &'static [u8],
    make: &'static str,
    model: Option<(usize, usize)>,
    exposure: Option<(usize, f64)>,
    f_number: Option<usize>,
    focal: Option<usize>,
    iso: Option<(usize, bool)>,
}

const LAYOUTS: [Layout; 6] = [
    Layout {
        starts: b"NIKON DIGITAL CAMERA\0",
        make: "NIKON",
        model: Some((0x18, 8)),
        exposure: Some((0x26, 10.0)),
        f_number: Some(0x2a),
        focal: Some(0x48),
        iso: Some((0xdf, false)),
    },
    Layout {
        starts: b"PENTAX DIGITAL CAMERA\0",
        make: "PENTAX",
        model: None,
        exposure: Some((0x26, 10.0)),
        f_number: Some(0x2a),
        focal: Some(0x48),
        iso: Some((0xaf, false)),
    },
    Layout {
        starts: b"SAMSUNG DIGITAL CAMERA\0",
        make: "Samsung",
        model: Some((0x18, 16)),
        exposure: Some((0x2e, 10.0)),
        f_number: Some(0x32),
        focal: None,
        iso: Some((0x6a, true)),
    },
    Layout {
        starts: b"FUJIFILM DIGITAL CAMERA\0",
        make: "FUJIFILM",
        model: Some((0x18, 16)),
        exposure: Some((0x2e, 1.0)),
        f_number: Some(0x32),
        focal: None,
        iso: None,
    },
    Layout {
        starts: b"EASTMAN KODAK COMPANY",
        make: "EASTMAN KODAK COMPANY",
        model: Some((0x16, 42)),
        exposure: Some((0x4e, 10.0)),
        f_number: Some(0x52),
        focal: Some(0x70),
        iso: None,
    },
    Layout {
        starts: b"OLYMPUS DIGITAL CAMERA",
        make: "OLYMPUS",
        model: Some((0x18, 24)),
        exposure: None,
        f_number: None,
        focal: None,
        iso: None,
    },
];

const ISO_RANGE: std::ops::RangeInclusive<u32> = 50..=4_000_000;

fn tags(block: &[u8], camera: &mut Camera) {
    let Some(layout) = LAYOUTS.iter().find(|l| block.starts_with(l.starts)) else {
        return;
    };
    let rational = |at: usize| ratio(le32(block, at)?, le32(block, at + 4)?);
    camera.make = Some(layout.make.into());
    camera.model = layout.model.and_then(|(at, max)| text_at(block, at, max));
    camera.exposure_s = layout.exposure.and_then(|(at, scale)| {
        le32(block, at)
            .filter(|&v| v > 0)
            .map(|v| scale / f64::from(v))
    });
    camera.f_number = layout.f_number.and_then(rational).filter(|v| *v < 100.0);
    camera.focal_mm = layout.focal.and_then(rational).filter(|v| *v < 10_000.0);
    camera.iso = layout
        .iso
        .and_then(|(at, long)| {
            if long {
                le32(block, at)
            } else {
                le16(block, at).map(u32::from)
            }
        })
        .filter(|v| ISO_RANGE.contains(v));
}

fn panasonic(block: &[u8], camera: &mut Camera) -> Option<Vec<u8>> {
    let named = |at: usize| {
        let readable = block
            .get(at..at + 6)?
            .iter()
            .all(|b| b.is_ascii_graphic() || *b == b' ');
        readable.then(|| text_at(block, at, 16))?
    };
    if block.starts_with(b"LEICA") || block.starts_with(b"Panasonic") {
        camera.make = text_at(block, 0, 22);
        camera.model = text_at(block, 0x16, 30);
    } else if let Some(model) = named(4).or_else(|| named(0x0c)) {
        camera.make = Some("Panasonic".into());
        camera.model = Some(model);
    }
    exif_of_jpeg(block.get(0x10..)?)
}

const MAX_RECORDS: usize = 4096;

fn nikon(block: &[u8], camera: &mut Camera) {
    let Some(start) = block.windows(4).take(64).position(|w| w == b"NCTG") else {
        return;
    };
    let records = &block[start + 4..];
    let mut at = 0usize;
    for _ in 0..MAX_RECORDS {
        let (Some(tag), Some(format), Some(count)) = (
            be32(records, at),
            be16(records, at + 4),
            be16(records, at + 6),
        ) else {
            return;
        };
        let width = match format {
            1 | 2 | 6 | 7 => 1,
            3 | 8 => 2,
            4 | 9 | 11 => 4,
            5 | 10 | 12 => 8,
            _ => return,
        };
        let from = at + 8;
        let to = from + usize::from(count) * width;
        let Some(value) = records.get(from..to) else {
            return;
        };
        let rational = || ratio(be32(value, 0)?, be32(value, 4)?);
        match tag {
            0x01 => camera.make = clean_text(value),
            0x02 => camera.model = clean_text(value),
            0x12 => {
                camera.taken = clean_text(value)
                    .and_then(|t| when::parse(&t, &TimeZone::UTC))
                    .map(|w| When { zone: None, ..w });
            }
            0x0110_829a => camera.exposure_s = rational(),
            0x0110_829d => camera.f_number = rational(),
            0x0110_920a => camera.focal_mm = rational(),
            0x0110_a434 => camera.lens = clean_text(value),
            _ => {}
        }
        at = to;
    }
}

fn gopro(block: &[u8], camera: &mut Camera) {
    let mut at = 0usize;
    for _ in 0..MAX_RECORDS {
        let Some(head) = block.get(at..at + 8) else {
            return;
        };
        let (kind, size) = (head[4], usize::from(head[5]));
        let len = size * usize::from(u16::from_be_bytes([head[6], head[7]]));
        let body = at + 8;
        if kind == 0 {
            at = body;
            continue;
        }
        let Some(value) = block.get(body..body + len) else {
            return;
        };
        match (kind, &head[..4]) {
            (b'c', b"MINF") => camera.model = clean_text(value),
            (b'c', b"CASN") => camera.serial = clean_text(value),
            _ => {}
        }
        at = body + len.next_multiple_of(4);
    }
}

fn phone_text(block: &[u8]) -> Option<String> {
    match block {
        [0, 0, 0, 0, _, _, text @ ..] => clean_text(text),
        text => clean_text(text),
    }
}

pub fn user_data(
    kind: &[u8; 4],
    block: &[u8],
    camera: &mut Camera,
    tz: &TimeZone,
) -> Option<Vec<u8>> {
    match kind {
        b"TAGS" => tags(block, camera),
        b"NCDT" => nikon(block, camera),
        b"PANA" | b"LEIC" => return panasonic(block, camera),
        b"CNMN" => {
            camera.make = Some("Canon".into());
            camera.model = clean_text(block);
        }
        b"mdln" => {
            camera.model = clean_text(block);
            camera.make.get_or_insert_with(|| "Samsung".into());
        }
        b"@sec" => {
            camera.make = text_at(block, 0, 32);
            camera.model = text_at(block, 32, 32);
        }
        b"GPMF" | b"FIRM" | b"CAME" => {
            camera.make = Some("GoPro".into());
            if kind == b"GPMF" {
                gopro(block, camera);
            }
        }
        b"manu" => camera.make = phone_text(block),
        b"modl" => camera.model = phone_text(block),
        b"date" => {
            camera.taken = phone_text(block)
                .and_then(|t| when::parse(&t, tz))
                .or(camera.taken.take());
        }
        b"SIGM" | b"RMKN" => {
            return jpegmeta::Tiff::new(block).map(|_| block.to_vec());
        }
        _ => {}
    }
    None
}
