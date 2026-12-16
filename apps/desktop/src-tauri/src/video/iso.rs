use std::io::{self, Read, Seek};

use jiff::tz::TimeZone;

use super::source::{Source, be16, be32, be64, clean_text};
use super::when::{self, When};
use super::{Camera, MAX_DURATION_MS, VideoMeta, codec_name, makers, sony};

const MAX_TOP: usize = 4096;
const MAX_CHILDREN: usize = 1024;
const MAX_TRACKS: usize = 64;
const MAX_VALUE: usize = 4096;
const MAX_KEYS: usize = 64 * 1024;
const MAX_MAKER: usize = 1024 * 1024;
const MAX_XMP: usize = 1024 * 1024;

const XMP_UUID: [u8; 16] = [
    0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac,
];
const CANON_UUID: [u8; 16] = [
    0x85, 0xc0, 0xb6, 0x87, 0x82, 0x0f, 0x11, 0xe0, 0x81, 0x11, 0xf4, 0xce, 0x46, 0x2b, 0x6a, 0x48,
];

#[derive(Debug, Clone, Copy)]
pub struct Atom {
    pub kind: [u8; 4],
    pub body: u64,
    pub end: u64,
}

fn atom_at<R: Read + Seek>(s: &mut Source<R>, at: u64, limit: u64) -> io::Result<Option<Atom>> {
    if at.checked_add(8).is_none_or(|head| head > limit) {
        return Ok(None);
    }
    let Some(head) = s.bytes(at, 8)?.and_then(|b| <[u8; 8]>::try_from(b).ok()) else {
        return Ok(None);
    };
    let (size, header) = match be32(&head, 0).unwrap_or_default() {
        0 => (limit - at, 8),
        1 => match s.bytes(at + 8, 8)?.and_then(|b| be64(b, 0)) {
            Some(large) => (large, 16),
            None => return Ok(None),
        },
        n => (u64::from(n), 8),
    };
    if size < header {
        return Ok(None);
    }
    Ok(Some(Atom {
        kind: [head[4], head[5], head[6], head[7]],
        body: at + header,
        end: at.saturating_add(size).min(limit),
    }))
}

pub fn atoms<R: Read + Seek>(
    s: &mut Source<R>,
    from: u64,
    limit: u64,
    max: usize,
) -> io::Result<Vec<Atom>> {
    let mut out = Vec::new();
    let mut at = from;
    while out.len() < max {
        let Some(atom) = atom_at(s, at, limit)? else {
            break;
        };
        at = atom.end;
        out.push(atom);
    }
    Ok(out)
}

fn child<R: Read + Seek>(
    s: &mut Source<R>,
    parent: &Atom,
    kind: &[u8; 4],
) -> io::Result<Option<Atom>> {
    Ok(atoms(s, parent.body, parent.end, MAX_CHILDREN)?
        .into_iter()
        .find(|a| &a.kind == kind))
}

fn body<R: Read + Seek>(s: &mut Source<R>, atom: &Atom, max: usize) -> io::Result<Option<Vec<u8>>> {
    s.range(atom.body, atom.end, max)
}

fn duration_in_ms(duration: u64, timescale: u32) -> Option<u64> {
    if timescale == 0 || duration == 0 || duration == u64::from(u32::MAX) || duration == u64::MAX {
        return None;
    }
    let ms = u64::try_from(u128::from(duration) * 1000 / u128::from(timescale)).ok()?;
    (ms <= MAX_DURATION_MS).then_some(ms)
}

struct MovieHeader {
    created: u64,
    timescale: u32,
    duration: u64,
}

fn movie_header(b: &[u8]) -> Option<MovieHeader> {
    Some(if *b.first()? == 1 {
        MovieHeader {
            created: be64(b, 4)?,
            timescale: be32(b, 20)?,
            duration: be64(b, 24)?,
        }
    } else {
        MovieHeader {
            created: be32(b, 4)?.into(),
            timescale: be32(b, 12)?,
            duration: be32(b, 16)?.into(),
        }
    })
}

#[derive(Default)]
struct Movie {
    meta: VideoMeta,
    shown_size: Option<(u32, u32)>,
    cover_only: bool,
    recorded: Camera,
    maker: Camera,
    sony: Camera,
    content_date: Option<When>,
    place: Option<(f64, f64)>,
    created: Option<String>,
}

impl Movie {
    fn named_value(&mut self, name: &str, value: &str, tz: &TimeZone) {
        let name = name.to_ascii_lowercase();
        let name = name.strip_prefix("com.apple.quicktime.").unwrap_or(&name);
        let text = || Some(value.to_string());
        let number = || {
            let parsed = value.parse::<f64>().ok();
            parsed.filter(|v| *v > 0.0 && *v < 100_000.0)
        };
        match name {
            "make" => self.recorded.make = text(),
            "model" => self.recorded.model = text(),
            "software" => self.recorded.software = text(),
            "creationdate" => {
                if let Some(when) = when::parse(value, tz) {
                    self.recorded.taken = Some(when);
                }
            }
            "location.iso6709" => {
                if let Some(gps) = parse_iso6709(value.as_bytes()) {
                    self.recorded.gps = Some(gps);
                }
            }
            "camera.lens_model" => self.recorded.lens = text(),
            "camera.focal_length.35mm_equivalent" => {
                self.recorded.focal_35mm = number().map(|v| v.round() as u32);
            }
            "com.android.manufacturer" | "com.apple.proapps.image.{tiff}.make" => {
                self.maker.make = text();
            }
            "com.android.model" | "com.apple.proapps.image.{tiff}.model" => {
                self.maker.model = text();
            }
            "com.apple.proapps.exif.{exif}.fnumber" => self.maker.f_number = number(),
            _ => {}
        }
    }

    fn user_text(&mut self, tag: &[u8], body: &[u8], tz: &TimeZone) {
        let Some(text) = clean_text(international_text(body)) else {
            return;
        };
        match tag {
            b"mak" => self.recorded.make = Some(text),
            b"mod" => self.recorded.model = Some(text),
            b"swr" => self.recorded.software = Some(text),
            b"day" => {
                if let Some(when) = when::parse(&text, tz) {
                    self.content_date = Some(when);
                }
            }
            b"xyz" => {
                if let Some(gps) = parse_iso6709(text.as_bytes()) {
                    self.recorded.gps = Some(gps);
                }
            }
            b"mdl" => {
                self.maker.model = Some(text);
                self.maker.make.get_or_insert_with(|| "DJI".into());
            }
            _ => {}
        }
    }

    fn finish(self) -> VideoMeta {
        let mut meta = self.meta;
        meta.camera = self.recorded.or(self.maker).or(self.sony);
        meta.camera.taken = meta
            .camera
            .taken
            .or(self.content_date)
            .or(self.created.map(|local| When { local, zone: None }));
        meta.camera.gps = meta.camera.gps.or(self.place);
        if let Some((width, height)) = self.shown_size {
            meta.set_size(width, height);
        }
        meta
    }
}

fn international_text(body: &[u8]) -> &[u8] {
    let len = be16(body, 0).map_or(0, usize::from);
    match body.get(4..4 + len) {
        Some(text) if len > 0 => text,
        _ => body,
    }
}

fn data_value(data: &[u8]) -> Option<String> {
    let kind = be32(data, 0)? & 0x00ff_ffff;
    let value = data.get(8..)?;
    match kind {
        2 => {
            let units: Vec<u16> = value
                .as_chunks::<2>()
                .0
                .iter()
                .map(|c| u16::from_be_bytes(*c))
                .collect();
            clean_text(String::from_utf16_lossy(&units).as_bytes())
        }
        21 | 22 | 65..=78 => {
            let bytes = value.get(..value.len().min(8))?;
            let number = bytes.iter().fold(0u64, |n, &b| (n << 8) | u64::from(b));
            (!bytes.is_empty()).then(|| number.to_string())
        }
        23 => be32(value, 0).map(|v| f32::from_bits(v).to_string()),
        24 => be64(value, 0).map(|v| f64::from_bits(v).to_string()),
        _ => clean_text(value),
    }
}

fn key_names(keys: &[u8]) -> Vec<String> {
    let count = be32(keys, 4).unwrap_or_default() as usize;
    let mut out = Vec::new();
    let mut at = 8usize;
    while out.len() < count.min(MAX_CHILDREN) {
        let Some(size) = be32(keys, at).map(|n| n as usize).filter(|&n| n >= 8) else {
            break;
        };
        let Some(name) = keys.get(at + 8..at + size) else {
            break;
        };
        out.push(String::from_utf8_lossy(name).into_owned());
        at += size;
    }
    out
}

fn metadata<R: Read + Seek>(
    s: &mut Source<R>,
    meta: &Atom,
    movie: &mut Movie,
    tz: &TimeZone,
) -> io::Result<()> {
    let full_box = s.bytes(meta.body, 4)?.is_some_and(|b| b == [0; 4]);
    let from = if full_box { meta.body + 4 } else { meta.body };
    let parts = atoms(s, from, meta.end, MAX_CHILDREN)?;
    let find = |kind: &[u8; 4]| parts.iter().find(|a| &a.kind == kind).copied();
    let Some(items) = find(b"ilst") else {
        return Ok(());
    };
    let names = match find(b"keys") {
        Some(keys) => key_names(&body(s, &keys, MAX_KEYS)?.unwrap_or_default()),
        None => Vec::new(),
    };
    for item in atoms(s, items.body, items.end, MAX_CHILDREN)? {
        let index = u32::from_be_bytes(item.kind).wrapping_sub(1) as usize;
        let name = match (names.get(index), &item.kind) {
            (Some(name), _) => name.as_str(),
            (None, b"\xa9xyz") => "location.iso6709",
            (None, b"manu") => "make",
            (None, b"modl") => "model",
            _ => continue,
        };
        let Some(data) = child(s, &item, b"data")? else {
            continue;
        };
        if let Some(value) = body(s, &data, MAX_VALUE)?.and_then(|d| data_value(&d)) {
            movie.named_value(name, &value, tz);
        }
    }
    Ok(())
}

fn place_of(body: &[u8]) -> Option<(f64, f64)> {
    let name = body.get(6..)?;
    let wide = name.starts_with(&[0xfe, 0xff]) || name.starts_with(&[0xff, 0xfe]);
    let after = if wide {
        name.as_chunks::<2>().0.iter().position(|c| *c == [0, 0])? * 2 + 2
    } else {
        name.iter().position(|&b| b == 0)? + 1
    };
    let fixed = |at: usize| be32(name, after + 1 + at).map(|v| f64::from(v as i32) / 65536.0);
    let (lon, lat) = (fixed(0)?, fixed(4)?);
    (lat.abs() <= 90.0 && lon.abs() <= 180.0 && (lat, lon) != (0.0, 0.0)).then_some((lat, lon))
}

fn user_data<R: Read + Seek>(
    s: &mut Source<R>,
    udta: &Atom,
    movie: &mut Movie,
    tz: &TimeZone,
) -> io::Result<()> {
    for atom in atoms(s, udta.body, udta.end, MAX_CHILDREN)? {
        match &atom.kind {
            b"meta" => metadata(s, &atom, movie, tz)?,
            b"loci" => {
                if let Some(found) = body(s, &atom, MAX_VALUE)?.and_then(|b| place_of(&b)) {
                    movie.place = Some(found);
                }
            }
            b"XMP_" => keep_xmp(body(s, &atom, MAX_XMP)?, movie),
            b"CNTH" => canon_thumbnail(s, &atom, movie)?,
            b"smta" => {
                let inner = Atom {
                    body: atom.body + 4,
                    ..atom
                };
                if let Some(model) = child(s, &inner, b"mdln")?
                    && let Some(text) = body(s, &model, MAX_VALUE)?
                {
                    makers::user_data(b"mdln", &text, &mut movie.maker, tz);
                }
            }
            kind if makers::knows(kind) => {
                if let Some(block) = body(s, &atom, MAX_MAKER)? {
                    let exif = makers::user_data(kind, &block, &mut movie.maker, tz);
                    movie.meta.exif.extend(exif);
                }
            }
            [0xa9 | b'@', tag @ ..] => {
                if let Some(text) = body(s, &atom, MAX_VALUE)? {
                    movie.user_text(tag, &text, tz);
                }
            }
            _ => {}
        }
    }
    Ok(())
}

fn canon_thumbnail<R: Read + Seek>(
    s: &mut Source<R>,
    parent: &Atom,
    movie: &mut Movie,
) -> io::Result<()> {
    if let Some(picture) = child(s, parent, b"CNDA")?
        && let Some(jpeg) = body(s, &picture, MAX_MAKER)?
    {
        movie.meta.exif.extend(makers::exif_of_jpeg(&jpeg));
    }
    Ok(())
}

fn canon<R: Read + Seek>(s: &mut Source<R>, parent: &Atom, movie: &mut Movie) -> io::Result<()> {
    for atom in atoms(s, parent.body, parent.end, MAX_CHILDREN)? {
        let pointer = match &atom.kind {
            b"CNTH" => {
                canon_thumbnail(s, &atom, movie)?;
                continue;
            }
            b"CMT1" => None,
            b"CMT2" => Some(0x8769),
            b"CMT4" => Some(0x8825),
            _ => continue,
        };
        let Some(tiff) = body(s, &atom, MAX_MAKER)? else {
            continue;
        };
        movie.meta.exif.extend(match pointer {
            Some(pointer) => makers::as_sub_directory(tiff, pointer),
            None => Some(tiff),
        });
    }
    Ok(())
}

fn keep_xmp(bytes: Option<Vec<u8>>, movie: &mut Movie) {
    if let Some(text) = bytes.and_then(|b| String::from_utf8(b).ok()) {
        movie.meta.xmp = Some(text);
    }
}

fn uuid<R: Read + Seek>(s: &mut Source<R>, atom: &Atom, movie: &mut Movie) -> io::Result<()> {
    let id = s
        .bytes(atom.body, 16)?
        .and_then(|b| <[u8; 16]>::try_from(b).ok());
    let inner = Atom {
        body: atom.body + 16,
        ..*atom
    };
    if id == Some(XMP_UUID) {
        keep_xmp(body(s, &inner, MAX_XMP)?, movie);
    } else if id == Some(CANON_UUID) {
        canon(s, &inner, movie)?;
    }
    Ok(())
}

fn whole_side(value: u32) -> u32 {
    if value >> 16 == 0 { value } else { value >> 16 }
}

fn track_size(tkhd: &[u8]) -> Option<(u32, u32)> {
    let matrix = if *tkhd.first()? == 1 { 52 } else { 40 };
    let (a, b) = (be32(tkhd, matrix)? as i32, be32(tkhd, matrix + 4)? as i32);
    let width = whole_side(be32(tkhd, matrix + 36)?);
    let height = whole_side(be32(tkhd, matrix + 40)?);
    let upright = a.unsigned_abs() >= b.unsigned_abs();
    (width > 0 && height > 0).then_some(if upright {
        (width, height)
    } else {
        (height, width)
    })
}

const COVER_CODECS: [&str; 3] = ["mjpeg", "png", "gif"];

fn track<R: Read + Seek>(
    s: &mut Source<R>,
    trak: &Atom,
    movie: &mut Movie,
    tz: &TimeZone,
) -> io::Result<()> {
    let parts = atoms(s, trak.body, trak.end, MAX_CHILDREN)?;
    let find = |kind: &[u8; 4]| parts.iter().find(|a| &a.kind == kind).copied();
    let Some(mdia) = find(b"mdia") else {
        return Ok(());
    };
    let handler = match child(s, &mdia, b"hdlr")? {
        Some(hdlr) => s.start_of(hdlr.body, hdlr.end, 12)?,
        None => None,
    };
    let Some(minf) = child(s, &mdia, b"minf")? else {
        return Ok(());
    };
    let Some(table) = child(s, &minf, b"stbl")? else {
        return Ok(());
    };
    let entry = match child(s, &table, b"stsd")? {
        Some(stsd) => s.start_of(stsd.body, stsd.end, 44)?.unwrap_or_default(),
        None => Vec::new(),
    };
    let format = entry.get(12..16).unwrap_or_default();
    if handler.is_some_and(|h| h.ends_with(b"vide")) {
        let codec = codec_name(format);
        let cover = codec.as_deref().is_some_and(|c| COVER_CODECS.contains(&c));
        if movie.shown_size.is_none() || (movie.cover_only && !cover) {
            let header = match find(b"tkhd") {
                Some(tkhd) => s.start_of(tkhd.body, tkhd.end, 96)?.unwrap_or_default(),
                None => Vec::new(),
            };
            let coded = || {
                let side = |at| be16(&entry, at).map(u32::from);
                Some((side(40)?, side(42)?))
            };
            movie.shown_size = track_size(&header).or_else(coded);
            movie.meta.codec = codec;
            movie.cover_only = cover;
        }
        if let Some(meta) = find(b"meta") {
            metadata(s, &meta, movie, tz)?;
        }
    } else if format == b"rtmd" {
        sony::first_sample(s, &table, &mut movie.sony)?;
    }
    Ok(())
}

pub fn sample_table<R: Read + Seek>(
    s: &mut Source<R>,
    table: &Atom,
) -> io::Result<Option<(u64, u64)>> {
    let mut size = None;
    let mut offset = None;
    for atom in atoms(s, table.body, table.end, MAX_CHILDREN)? {
        let head = s.start_of(atom.body, atom.end, 16)?.unwrap_or_default();
        match &atom.kind {
            b"stsz" => {
                let same = be32(&head, 4).filter(|&n| n > 0);
                size = same.or_else(|| be32(&head, 12)).map(u64::from);
            }
            b"stco" => offset = be32(&head, 8).map(u64::from),
            b"co64" => offset = be64(&head, 8),
            _ => {}
        }
    }
    Ok(offset.zip(size))
}

fn fragments_ms<R: Read + Seek>(
    s: &mut Source<R>,
    mvex: &Atom,
    timescale: u32,
) -> io::Result<Option<u64>> {
    let Some(total) = child(s, mvex, b"mehd")? else {
        return Ok(None);
    };
    let head = s.start_of(total.body, total.end, 12)?.unwrap_or_default();
    let units = if head.first() == Some(&1) {
        be64(&head, 4)
    } else {
        be32(&head, 4).map(u64::from)
    };
    Ok(units.and_then(|u| duration_in_ms(u, timescale)))
}

fn movie_box<R: Read + Seek>(
    s: &mut Source<R>,
    moov: &Atom,
    movie: &mut Movie,
    tz: &TimeZone,
) -> io::Result<()> {
    let mut timescale = 0;
    let mut tracks = 0;
    for atom in atoms(s, moov.body, moov.end, MAX_CHILDREN)? {
        match &atom.kind {
            b"mvhd" => {
                let head = s.start_of(atom.body, atom.end, 32)?.unwrap_or_default();
                if let Some(header) = movie_header(&head) {
                    timescale = header.timescale;
                    movie.meta.duration_ms = duration_in_ms(header.duration, timescale);
                    movie.created = when::quicktime(header.created, tz);
                }
            }
            b"mvex" if movie.meta.duration_ms.is_none() => {
                movie.meta.duration_ms = fragments_ms(s, &atom, timescale)?;
            }
            b"trak" if tracks < MAX_TRACKS => {
                tracks += 1;
                track(s, &atom, movie, tz)?;
            }
            b"udta" => user_data(s, &atom, movie, tz)?,
            b"meta" => metadata(s, &atom, movie, tz)?,
            b"uuid" => uuid(s, &atom, movie)?,
            _ => {}
        }
    }
    Ok(())
}

pub fn read<R: Read + Seek>(s: &mut Source<R>, tz: &TimeZone) -> io::Result<VideoMeta> {
    let mut movie = Movie::default();
    let mut found = false;
    let mut at = 0;
    for _ in 0..MAX_TOP {
        let Some(atom) = atom_at(s, at, s.len())? else {
            break;
        };
        match &atom.kind {
            b"moov" if !found => {
                found = true;
                movie_box(s, &atom, &mut movie, tz)?;
            }
            b"moof" if found => break,
            b"meta" => sony::document(s, &atom, &mut movie.sony, tz)?,
            b"uuid" => uuid(s, &atom, &mut movie)?,
            _ => {}
        }
        at = atom.end;
    }
    Ok(movie.finish())
}

fn iso6709_part(token: &str, degree_digits: usize, most: f64) -> Option<f64> {
    let (sign, rest) = match token.as_bytes().first()? {
        b'+' => (1.0, &token[1..]),
        b'-' => (-1.0, &token[1..]),
        _ => return None,
    };
    let int_len = rest.find('.').unwrap_or(rest.len());
    let (int, frac) = rest.split_at(int_len);
    if int.is_empty()
        || !int.bytes().all(|c| c.is_ascii_digit())
        || !frac.bytes().skip(1).all(|c| c.is_ascii_digit())
    {
        return None;
    }
    let number = |text: &str| text.parse::<f64>().ok();
    let value = if int.len() <= degree_digits {
        number(&format!("{int}{frac}"))?
    } else if int.len() == degree_digits + 2 {
        number(&int[..degree_digits])? + number(&format!("{}{frac}", &int[degree_digits..]))? / 60.0
    } else if int.len() == degree_digits + 4 {
        number(&int[..degree_digits])?
            + number(&int[degree_digits..degree_digits + 2])? / 60.0
            + number(&format!("{}{frac}", &int[degree_digits + 2..]))? / 3600.0
    } else {
        return None;
    };
    (value <= most).then_some(sign * value)
}

pub fn parse_iso6709(text: &[u8]) -> Option<(f64, f64)> {
    let text = std::str::from_utf8(text)
        .ok()?
        .trim_matches(|c: char| c.is_whitespace() || c == '\0');
    let mut starts = text.match_indices(['+', '-']).map(|(i, _)| i);
    let (lat_at, lon_at) = (starts.next()?, starts.next()?);
    if lat_at != 0 {
        return None;
    }
    let lon_end = text[lon_at + 1..]
        .find(|c: char| !(c.is_ascii_digit() || c == '.'))
        .map_or(text.len(), |i| lon_at + 1 + i);
    Some((
        iso6709_part(&text[..lon_at], 2, 90.0)?,
        iso6709_part(&text[lon_at..lon_end], 3, 180.0)?,
    ))
}
