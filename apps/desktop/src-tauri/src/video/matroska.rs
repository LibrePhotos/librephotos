use std::io::{self, Read, Seek};

use jiff::tz::TimeZone;

use super::iso::parse_iso6709;
use super::source::{Source, be32, be64, clean_text};
use super::when::{self, When};
use super::{VideoMeta, codec_name, duration_ms};

const MAX_ELEMENTS: usize = 1024;
const MAX_VALUE: usize = 4096;

const EBML: u32 = 0x1A45_DFA3;
const SEGMENT: u32 = 0x1853_8067;
const SEEK_HEAD: u32 = 0x114D_9B74;
const SEEK: u32 = 0x4DBB;
const SEEK_ID: u32 = 0x53AB;
const SEEK_POSITION: u32 = 0x53AC;
const INFO: u32 = 0x1549_A966;
const TIMESTAMP_SCALE: u32 = 0x2A_D7B1;
const DURATION: u32 = 0x4489;
const DATE_UTC: u32 = 0x4461;
const TRACKS: u32 = 0x1654_AE6B;
const TRACK_ENTRY: u32 = 0xAE;
const TRACK_TYPE: u32 = 0x83;
const CODEC_ID: u32 = 0x86;
const CODEC_PRIVATE: u32 = 0x63A2;
const VIDEO: u32 = 0xE0;
const PIXEL_WIDTH: u32 = 0xB0;
const PIXEL_HEIGHT: u32 = 0xBA;
const TAGS: u32 = 0x1254_C367;
const TAG: u32 = 0x7373;
const SIMPLE_TAG: u32 = 0x67C8;
const TAG_NAME: u32 = 0x45A3;
const TAG_STRING: u32 = 0x4487;
const CLUSTER: u32 = 0x1F43_B675;

#[derive(Clone, Copy)]
struct Element {
    id: u32,
    body: u64,
    end: u64,
}

fn element_at<R: Read + Seek>(
    s: &mut Source<R>,
    at: u64,
    limit: u64,
) -> io::Result<Option<Element>> {
    if at >= limit {
        return Ok(None);
    }
    let head = s.start_of(at, limit.min(s.len()), 12)?.unwrap_or_default();
    let Some(&first) = head.first() else {
        return Ok(None);
    };
    let id_len = first.leading_zeros() as usize + 1;
    let Some(id) = head.get(..id_len).filter(|_| id_len <= 4) else {
        return Ok(None);
    };
    let id = id.iter().fold(0u32, |n, &b| (n << 8) | u32::from(b));
    let Some(&lead) = head.get(id_len) else {
        return Ok(None);
    };
    let size_len = lead.leading_zeros() as usize + 1;
    let Some(size) = head
        .get(id_len..id_len + size_len)
        .filter(|_| size_len <= 8)
    else {
        return Ok(None);
    };
    let all = size.iter().fold(0u64, |n, &b| (n << 8) | u64::from(b));
    let mask = (1u64 << (7 * size_len)) - 1;
    let size = all & mask;
    let body = at + (id_len + size_len) as u64;
    let end = if size == mask {
        limit
    } else {
        body.saturating_add(size).min(limit)
    };
    Ok(Some(Element { id, body, end }))
}

fn elements<R: Read + Seek>(s: &mut Source<R>, parent: &Element) -> io::Result<Vec<Element>> {
    let mut out = Vec::new();
    let mut at = parent.body;
    while out.len() < MAX_ELEMENTS {
        let Some(element) = element_at(s, at, parent.end)? else {
            break;
        };
        if element.id == CLUSTER {
            break;
        }
        at = element.end;
        out.push(element);
    }
    Ok(out)
}

fn value<R: Read + Seek>(s: &mut Source<R>, e: &Element) -> io::Result<Vec<u8>> {
    Ok(s.range(e.body, e.end, MAX_VALUE)?.unwrap_or_default())
}

fn unsigned(bytes: &[u8]) -> Option<u64> {
    (1..=8)
        .contains(&bytes.len())
        .then(|| bytes.iter().fold(0u64, |n, &b| (n << 8) | u64::from(b)))
}

fn float(bytes: &[u8]) -> Option<f64> {
    match bytes.len() {
        4 => be32(bytes, 0).map(|v| f64::from(f32::from_bits(v))),
        8 => be64(bytes, 0).map(f64::from_bits),
        _ => None,
    }
}

fn info<R: Read + Seek>(
    s: &mut Source<R>,
    parent: &Element,
    meta: &mut VideoMeta,
    tz: &TimeZone,
) -> io::Result<()> {
    let mut scale = 1_000_000.0;
    let mut length = None;
    for e in elements(s, parent)? {
        match e.id {
            TIMESTAMP_SCALE => {
                scale = unsigned(&value(s, &e)?).map_or(scale, |v| v as f64);
            }
            DURATION => length = float(&value(s, &e)?),
            DATE_UTC => {
                meta.camera.taken = be64(&value(s, &e)?, 0)
                    .and_then(|v| when::matroska(v as i64, tz))
                    .map(|local| When { local, zone: None });
            }
            _ => {}
        }
    }
    meta.duration_ms = length.and_then(|l| duration_ms(l * scale, 1e9));
    Ok(())
}

fn codec_of(id: &str, private: &[u8]) -> Option<String> {
    let known = match id {
        "V_MPEG4/ISO/AVC" => "h264",
        "V_MPEGH/ISO/HEVC" => "hevc",
        "V_AV1" => "av1",
        "V_VP8" => "vp8",
        "V_VP9" => "vp9",
        "V_MPEG1" => "mpeg1video",
        "V_MPEG2" => "mpeg2video",
        "V_MJPEG" => "mjpeg",
        "V_PRORES" => "prores",
        "V_FFV1" => "ffv1",
        "V_THEORA" => "theora",
        "V_MS/VFW/FOURCC" | "V_QUICKTIME" => {
            let at = if id == "V_QUICKTIME" { 4 } else { 16 };
            return codec_name(private.get(at..at + 4)?);
        }
        _ if id.starts_with("V_MPEG4/") => "mpeg4",
        _ => return None,
    };
    Some(known.to_string())
}

fn tracks<R: Read + Seek>(
    s: &mut Source<R>,
    parent: &Element,
    meta: &mut VideoMeta,
) -> io::Result<()> {
    for entry in elements(s, parent)? {
        if entry.id != TRACK_ENTRY {
            continue;
        }
        let mut is_video = false;
        let mut codec = String::new();
        let mut private = Vec::new();
        let (mut width, mut height) = (0, 0);
        for e in elements(s, &entry)? {
            match e.id {
                TRACK_TYPE => is_video = unsigned(&value(s, &e)?) == Some(1),
                CODEC_ID => codec = clean_text(&value(s, &e)?).unwrap_or_default(),
                CODEC_PRIVATE => private = s.start_of(e.body, e.end, 64)?.unwrap_or_default(),
                VIDEO => {
                    for side in elements(s, &e)? {
                        let pixels = match side.id {
                            PIXEL_WIDTH => &mut width,
                            PIXEL_HEIGHT => &mut height,
                            _ => continue,
                        };
                        let found = unsigned(&value(s, &side)?);
                        *pixels = found.and_then(|v| u32::try_from(v).ok()).unwrap_or(0);
                    }
                }
                _ => {}
            }
        }
        if is_video {
            meta.set_size(width, height);
            meta.codec = codec_of(&codec, &private);
            return Ok(());
        }
    }
    Ok(())
}

fn tags<R: Read + Seek>(
    s: &mut Source<R>,
    parent: &Element,
    meta: &mut VideoMeta,
    tz: &TimeZone,
) -> io::Result<()> {
    for tag in elements(s, parent)? {
        if tag.id != TAG {
            continue;
        }
        for simple in elements(s, &tag)? {
            if simple.id != SIMPLE_TAG {
                continue;
            }
            let (mut name, mut text) = (None, None);
            for e in elements(s, &simple)? {
                match e.id {
                    TAG_NAME => name = clean_text(&value(s, &e)?),
                    TAG_STRING => text = clean_text(&value(s, &e)?),
                    _ => {}
                }
            }
            if let (Some(name), Some(text)) = (name, text) {
                named(&name, text, meta, tz);
            }
        }
    }
    Ok(())
}

fn named(name: &str, text: String, meta: &mut VideoMeta, tz: &TimeZone) {
    let name = name.to_ascii_lowercase();
    let camera = &mut meta.camera;
    match name.strip_prefix("com.apple.quicktime.").unwrap_or(&name) {
        "make" | "com.android.manufacturer" => camera.make = Some(text),
        "model" | "com.android.model" => camera.model = Some(text),
        "creationdate" => camera.taken = when::parse(&text, tz).or(camera.taken.take()),
        "location" | "location.iso6709" => {
            camera.gps = parse_iso6709(text.as_bytes()).or(camera.gps);
        }
        _ => {}
    }
}

const INDEXED: [u32; 3] = [INFO, TRACKS, TAGS];
const MAX_SEEK_HEADS: usize = 4;

fn note_places<R: Read + Seek>(
    s: &mut Source<R>,
    head: &Element,
    base: u64,
    places: &mut [Option<u64>; 3],
) -> io::Result<()> {
    for seek in elements(s, head)? {
        if seek.id != SEEK {
            continue;
        }
        let (mut id, mut position) = (None, None);
        for e in elements(s, &seek)? {
            match e.id {
                SEEK_ID => id = unsigned(&value(s, &e)?),
                SEEK_POSITION => position = unsigned(&value(s, &e)?),
                _ => {}
            }
        }
        if let (Some(id), Some(position)) = (id, position)
            && let Some(i) = INDEXED.iter().position(|&known| u64::from(known) == id)
        {
            places[i] = places[i].or(base.checked_add(position));
        }
    }
    Ok(())
}

pub fn read<R: Read + Seek>(s: &mut Source<R>, tz: &TimeZone) -> io::Result<VideoMeta> {
    let mut meta = VideoMeta::default();
    let len = s.len();
    let Some(ebml) = element_at(s, 0, len)?.filter(|e| e.id == EBML) else {
        return Ok(meta);
    };
    let Some(segment) = element_at(s, ebml.end, len)?.filter(|e| e.id == SEGMENT) else {
        return Ok(meta);
    };
    let mut found = elements(s, &segment)?;
    let mut places = [None; 3];
    for head in found
        .iter()
        .filter(|e| e.id == SEEK_HEAD)
        .take(MAX_SEEK_HEADS)
    {
        note_places(s, head, segment.body, &mut places)?;
    }
    for at in places.into_iter().flatten() {
        if !found.iter().any(|e| e.body > at && at + 12 >= e.body) {
            found.extend(element_at(s, at, segment.end)?);
        }
    }
    for e in found.iter().filter(|e| e.id == INFO).take(1) {
        info(s, e, &mut meta, tz)?;
    }
    for e in found.iter().filter(|e| e.id == TRACKS).take(1) {
        tracks(s, e, &mut meta)?;
    }
    for e in found.iter().filter(|e| e.id == TAGS).take(4) {
        tags(s, e, &mut meta, tz)?;
    }
    Ok(meta)
}
