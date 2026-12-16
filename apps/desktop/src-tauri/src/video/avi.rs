use std::io::{self, Read, Seek};

use jiff::tz::TimeZone;

use super::source::{Source, clean_text, le32};
use super::when::{self, When};
use super::{VideoMeta, codec_name, duration_ms};

const MAX_CHUNKS: usize = 256;
const MAX_HEADER: usize = 4096;

struct Chunk {
    kind: [u8; 4],
    list: [u8; 4],
    body: u64,
    end: u64,
}

fn chunks<R: Read + Seek>(s: &mut Source<R>, from: u64, limit: u64) -> io::Result<Vec<Chunk>> {
    let mut out = Vec::new();
    let mut at = from;
    while out.len() < MAX_CHUNKS && at.checked_add(8).is_some_and(|head| head <= limit) {
        let head = s.start_of(at, limit, 12)?.unwrap_or_default();
        let (Some(kind), Some(size)) = (head.get(..4), le32(&head, 4)) else {
            break;
        };
        let is_list = kind == b"LIST" || kind == b"RIFF";
        let list = head.get(8..12).filter(|_| is_list).unwrap_or(b"    ");
        let end = at + 8 + u64::from(size);
        out.push(Chunk {
            kind: kind.try_into().unwrap_or_default(),
            list: list.try_into().unwrap_or_default(),
            body: at + if is_list { 12 } else { 8 },
            end: end.min(limit),
        });
        at = end + end % 2;
    }
    Ok(out)
}

fn stream<R: Read + Seek>(s: &mut Source<R>, list: &Chunk, meta: &mut VideoMeta) -> io::Result<()> {
    let mut header = Vec::new();
    let mut format = Vec::new();
    for chunk in chunks(s, list.body, list.end)? {
        let read = s.start_of(chunk.body, chunk.end, 64)?.unwrap_or_default();
        match &chunk.kind {
            b"strh" => header = read,
            b"strf" => format = read,
            _ => {}
        }
    }
    if !header.starts_with(b"vids") || meta.codec.is_some() {
        return Ok(());
    }
    meta.codec = [format.get(16..20), header.get(4..8)]
        .into_iter()
        .flatten()
        .find_map(codec_name);
    if let (Some(scale), Some(rate), Some(length)) =
        (le32(&header, 20), le32(&header, 24), le32(&header, 32))
        && rate > 0
    {
        let units = f64::from(length) * f64::from(scale);
        meta.duration_ms = duration_ms(units, f64::from(rate));
    }
    if let (Some(width), Some(height)) = (le32(&format, 4), le32(&format, 8)) {
        meta.set_size(width, (height as i32).unsigned_abs());
    }
    Ok(())
}

pub fn read<R: Read + Seek>(s: &mut Source<R>, tz: &TimeZone) -> io::Result<VideoMeta> {
    let mut meta = VideoMeta::default();
    let len = s.len();
    let Some(riff) = chunks(s, 0, len.min(12))?
        .into_iter()
        .find(|c| &c.kind == b"RIFF" && &c.list == b"AVI ")
    else {
        return Ok(meta);
    };
    for part in chunks(s, riff.body, len)? {
        match &part.list {
            b"hdrl" => {
                for chunk in chunks(s, part.body, part.end)? {
                    if &chunk.list == b"strl" {
                        stream(s, &chunk, &mut meta)?;
                    } else if &chunk.kind == b"IDIT" {
                        let text = s.range(chunk.body, chunk.end, MAX_HEADER)?;
                        meta.camera.taken = text
                            .and_then(|t| clean_text(&t))
                            .and_then(|t| when::riff(&t, tz))
                            .map(|local| When { local, zone: None });
                    }
                }
            }
            b"INFO" => {
                for chunk in chunks(s, part.body, part.end)? {
                    if &chunk.kind == b"ISFT" {
                        let text = s.range(chunk.body, chunk.end, MAX_HEADER)?;
                        meta.camera.software = text.and_then(|t| clean_text(&t));
                    }
                }
            }
            b"movi" => break,
            _ => {}
        }
    }
    Ok(meta)
}
