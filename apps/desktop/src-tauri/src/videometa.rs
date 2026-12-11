use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

const MAX_BOXES: usize = 4096;

struct BoxHeader {
    kind: [u8; 4],
    body: u64,
    end: u64,
}

fn read_header<R: Read + Seek>(r: &mut R, limit: u64) -> Option<BoxHeader> {
    let start = r.stream_position().ok()?;
    if start.checked_add(8)? > limit {
        return None;
    }
    let mut head = [0u8; 8];
    r.read_exact(&mut head).ok()?;
    let size32 = u32::from_be_bytes(head[..4].try_into().ok()?);
    let kind: [u8; 4] = head[4..].try_into().ok()?;
    let (size, header) = match size32 {
        0 => (limit - start, 8),
        1 => {
            let mut large = [0u8; 8];
            r.read_exact(&mut large).ok()?;
            (u64::from_be_bytes(large), 16)
        }
        n => (u64::from(n), 8),
    };
    if size < header {
        return None;
    }
    let end = start.checked_add(size)?.min(limit);
    Some(BoxHeader {
        kind,
        body: start + header,
        end,
    })
}

fn find_box<R: Read + Seek>(r: &mut R, from: u64, limit: u64, kind: &[u8; 4]) -> Option<BoxHeader> {
    r.seek(SeekFrom::Start(from)).ok()?;
    for _ in 0..MAX_BOXES {
        let b = read_header(r, limit)?;
        if &b.kind == kind {
            return Some(b);
        }
        r.seek(SeekFrom::Start(b.end)).ok()?;
    }
    None
}

const MAX_DURATION_MS: u64 = 7 * 24 * 60 * 60 * 1000;

fn mvhd_duration_ms<R: Read + Seek>(r: &mut R, mvhd: &BoxHeader) -> Option<u64> {
    r.seek(SeekFrom::Start(mvhd.body)).ok()?;
    let mut version = [0u8; 4];
    r.read_exact(&mut version).ok()?;
    let (timescale, duration) = if version[0] == 1 {
        let mut b = [0u8; 28];
        r.read_exact(&mut b).ok()?;
        (
            u32::from_be_bytes(b[16..20].try_into().ok()?),
            u64::from_be_bytes(b[20..28].try_into().ok()?),
        )
    } else {
        let mut b = [0u8; 16];
        r.read_exact(&mut b).ok()?;
        (
            u32::from_be_bytes(b[8..12].try_into().ok()?),
            u64::from(u32::from_be_bytes(b[12..16].try_into().ok()?)),
        )
    };
    if timescale == 0 || duration == 0 || duration == u64::from(u32::MAX) || duration == u64::MAX {
        return None;
    }
    let ms = u64::try_from(u128::from(duration) * 1000 / u128::from(timescale)).ok()?;
    (ms <= MAX_DURATION_MS).then_some(ms)
}

pub fn duration_ms_of<R: Read + Seek>(r: &mut R) -> Option<u64> {
    let len = r.seek(SeekFrom::End(0)).ok()?;
    let moov = find_box(r, 0, len, b"moov")?;
    let mvhd = find_box(r, moov.body, moov.end, b"mvhd")?;
    mvhd_duration_ms(r, &mvhd)
}

pub fn is_iso_media(ext: &str) -> bool {
    matches!(ext, "mp4" | "m4v" | "mov")
}

pub fn video_duration_ms(path: &Path) -> Option<u64> {
    let mut f = File::open(path).ok()?;
    duration_ms_of(&mut f)
}

const MAX_TEXT: u64 = 1024;
const MAX_KEYS: u64 = 64 * 1024;
const ISO6709_KEY: &[u8] = b"com.apple.quicktime.location.ISO6709";
const XYZ: [u8; 4] = *b"\xa9xyz";

fn body_bytes<R: Read + Seek>(r: &mut R, b: &BoxHeader, skip: u64, max: u64) -> Option<Vec<u8>> {
    let start = b.body.checked_add(skip)?;
    let len = b.end.checked_sub(start)?;
    if len > max {
        return None;
    }
    r.seek(SeekFrom::Start(start)).ok()?;
    let mut buf = vec![0u8; usize::try_from(len).ok()?];
    r.read_exact(&mut buf).ok()?;
    Some(buf)
}

fn meta_children<R: Read + Seek>(r: &mut R, meta: &BoxHeader) -> Option<u64> {
    r.seek(SeekFrom::Start(meta.body)).ok()?;
    let mut first = [0u8; 4];
    r.read_exact(&mut first).ok()?;
    Some(if u32::from_be_bytes(first) == 0 {
        meta.body + 4
    } else {
        meta.body
    })
}

fn data_text<R: Read + Seek>(r: &mut R, item: &BoxHeader) -> Option<Vec<u8>> {
    let data = find_box(r, item.body, item.end, b"data")?;
    body_bytes(r, &data, 8, MAX_TEXT)
}

fn key_index(keys: &[u8]) -> Option<u32> {
    let count = u32::from_be_bytes(keys.get(4..8)?.try_into().ok()?);
    let mut at = 8usize;
    for index in 1..=count {
        let size =
            usize::try_from(u32::from_be_bytes(keys.get(at..at + 4)?.try_into().ok()?)).ok()?;
        let name = keys.get(at + 8..at.checked_add(size)?)?;
        if size >= 8 && name == ISO6709_KEY {
            return Some(index);
        }
        at = at.checked_add(size.max(8))?;
    }
    None
}

fn keys_location<R: Read + Seek>(r: &mut R, meta: &BoxHeader) -> Option<Vec<u8>> {
    let from = meta_children(r, meta)?;
    let keys = find_box(r, from, meta.end, b"keys")?;
    let index = key_index(&body_bytes(r, &keys, 0, MAX_KEYS)?)?;
    let ilst = find_box(r, from, meta.end, b"ilst")?;
    let item = find_box(r, ilst.body, ilst.end, &index.to_be_bytes())?;
    data_text(r, &item)
}

fn item_list_location<R: Read + Seek>(r: &mut R, meta: &BoxHeader) -> Option<Vec<u8>> {
    let from = meta_children(r, meta)?;
    let ilst = find_box(r, from, meta.end, b"ilst")?;
    let item = find_box(r, ilst.body, ilst.end, &XYZ)?;
    data_text(r, &item)
}

fn user_data_location<R: Read + Seek>(r: &mut R, udta: &BoxHeader) -> Option<Vec<u8>> {
    let xyz = find_box(r, udta.body, udta.end, &XYZ)?;
    let body = body_bytes(r, &xyz, 0, MAX_TEXT)?;
    let len = usize::from(u16::from_be_bytes(body.get(..2)?.try_into().ok()?));
    Some(body.get(4..)?.iter().take(len).copied().collect())
}

fn iso6709_part(token: &str, degree_digits: usize) -> Option<f64> {
    let (sign, rest) = match token.as_bytes().first()? {
        b'+' => (1.0, &token[1..]),
        b'-' => (-1.0, &token[1..]),
        _ => return None,
    };
    let int_len = rest.find('.').unwrap_or(rest.len());
    let (int, frac) = rest.split_at(int_len);
    if !int.bytes().all(|c| c.is_ascii_digit()) || !frac.bytes().skip(1).all(|c| c.is_ascii_digit())
    {
        return None;
    }
    let degrees = int.get(..degree_digits)?;
    let value = match int.len() - degree_digits {
        0 => format!("{degrees}{frac}").parse::<f64>().ok()?,
        2 => {
            degrees.parse::<f64>().ok()?
                + format!("{}{frac}", &int[degree_digits..])
                    .parse::<f64>()
                    .ok()?
                    / 60.0
        }
        4 => {
            degrees.parse::<f64>().ok()?
                + int[degree_digits..degree_digits + 2].parse::<f64>().ok()? / 60.0
                + format!("{}{frac}", &int[degree_digits + 2..])
                    .parse::<f64>()
                    .ok()?
                    / 3600.0
        }
        _ => return None,
    };
    Some(sign * value)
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
        iso6709_part(&text[..lon_at], 2)?,
        iso6709_part(&text[lon_at..lon_end], 3)?,
    ))
}

pub fn gps_of<R: Read + Seek>(r: &mut R) -> Option<(f64, f64)> {
    let len = r.seek(SeekFrom::End(0)).ok()?;
    let moov = find_box(r, 0, len, b"moov")?;
    let meta = find_box(r, moov.body, moov.end, b"meta");
    let udta = find_box(r, moov.body, moov.end, b"udta");
    let udta_meta = udta
        .as_ref()
        .and_then(|u| find_box(r, u.body, u.end, b"meta"));
    let text = meta
        .as_ref()
        .and_then(|m| keys_location(r, m))
        .or_else(|| udta.as_ref().and_then(|u| user_data_location(r, u)))
        .or_else(|| udta_meta.as_ref().and_then(|m| item_list_location(r, m)))
        .or_else(|| meta.as_ref().and_then(|m| item_list_location(r, m)))?;
    parse_iso6709(&text)
}

pub fn video_gps(path: &Path) -> Option<(f64, f64)> {
    let mut f = File::open(path).ok()?;
    gps_of(&mut f)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    fn boxed(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
        let mut out = u32::try_from(body.len() + 8)
            .unwrap()
            .to_be_bytes()
            .to_vec();
        out.extend_from_slice(kind);
        out.extend_from_slice(body);
        out
    }

    fn mvhd_v0(timescale: u32, duration: u32) -> Vec<u8> {
        let mut body = vec![0u8; 4 + 8];
        body.extend_from_slice(&timescale.to_be_bytes());
        body.extend_from_slice(&duration.to_be_bytes());
        body.extend_from_slice(&[0u8; 80]);
        boxed(b"mvhd", &body)
    }

    fn mvhd_v1(timescale: u32, duration: u64) -> Vec<u8> {
        let mut body = vec![1u8, 0, 0, 0];
        body.extend_from_slice(&[0u8; 16]);
        body.extend_from_slice(&timescale.to_be_bytes());
        body.extend_from_slice(&duration.to_be_bytes());
        body.extend_from_slice(&[0u8; 80]);
        boxed(b"mvhd", &body)
    }

    #[test]
    fn reads_the_movie_header_after_the_media_data() {
        let mut file = boxed(b"ftyp", b"isom\0\0\0\0isom");
        file.extend(boxed(b"mdat", &[7u8; 1000]));
        let mut moov_body = boxed(b"udta", b"x");
        moov_body.extend(mvhd_v0(600, 4200));
        file.extend(boxed(b"moov", &moov_body));
        assert_eq!(duration_ms_of(&mut Cursor::new(file)), Some(7000));
    }

    #[test]
    fn reads_a_version_one_header_and_a_large_size() {
        let mut file = boxed(b"ftyp", b"qt  \0\0\0\0");
        let moov = boxed(b"moov", &mvhd_v1(90_000, 90_000 * 75 + 45_000));
        let mut large = 1u32.to_be_bytes().to_vec();
        large.extend_from_slice(b"free");
        large.extend_from_slice(&16u64.to_be_bytes());
        file.extend(large);
        file.extend(moov);
        assert_eq!(duration_ms_of(&mut Cursor::new(file)), Some(75_500));
    }

    #[test]
    fn gives_nothing_for_a_broken_or_unknown_length() {
        assert_eq!(
            duration_ms_of(&mut Cursor::new(b"not a movie".to_vec())),
            None
        );
        let file = boxed(b"moov", &mvhd_v0(0, 10));
        assert_eq!(duration_ms_of(&mut Cursor::new(file)), None);
        let mut cut = boxed(b"moov", &mvhd_v0(1000, 5000));
        cut.truncate(20);
        assert_eq!(duration_ms_of(&mut Cursor::new(cut)), None);
        let absurd = boxed(b"moov", &mvhd_v0(1, 4_000_000_000));
        assert_eq!(duration_ms_of(&mut Cursor::new(absurd)), None);
    }

    const XYZ: &[u8; 4] = b"\xa9xyz";

    fn data(text: &str) -> Vec<u8> {
        let mut body = 1u32.to_be_bytes().to_vec();
        body.extend_from_slice(&[0u8; 4]);
        body.extend_from_slice(text.as_bytes());
        boxed(b"data", &body)
    }

    fn user_data_text(text: &str) -> Vec<u8> {
        let mut body = u16::try_from(text.len()).unwrap().to_be_bytes().to_vec();
        body.extend_from_slice(&0x15c7u16.to_be_bytes());
        body.extend_from_slice(text.as_bytes());
        boxed(&XYZ, &body)
    }

    fn keys(names: &[&str]) -> Vec<u8> {
        let mut body = vec![0u8; 4];
        body.extend_from_slice(&u32::try_from(names.len()).unwrap().to_be_bytes());
        for name in names {
            body.extend_from_slice(&u32::try_from(name.len() + 8).unwrap().to_be_bytes());
            body.extend_from_slice(b"mdta");
            body.extend_from_slice(name.as_bytes());
        }
        boxed(b"keys", &body)
    }

    fn movie(children: &[Vec<u8>]) -> Cursor<Vec<u8>> {
        let mut file = boxed(b"ftyp", b"qt  \0\0\0\0");
        file.extend(boxed(b"mdat", &[7u8; 64]));
        let mut moov = mvhd_v0(600, 4200);
        for c in children {
            moov.extend_from_slice(c);
        }
        file.extend(boxed(b"moov", &moov));
        Cursor::new(file)
    }

    #[test]
    fn reads_the_apple_keys_location() {
        let mut items = boxed(&1u32.to_be_bytes(), &data("Apple"));
        items.extend(boxed(
            &2u32.to_be_bytes(),
            &data("+37.3349-122.0090+009.000/"),
        ));
        let mut meta = boxed(b"hdlr", &[0u8; 25]);
        meta.extend(keys(&[
            "com.apple.quicktime.make",
            "com.apple.quicktime.location.ISO6709",
        ]));
        meta.extend(boxed(b"ilst", &items));
        let mut file = movie(&[boxed(b"meta", &meta)]);
        assert_eq!(gps_of(&mut file), Some((37.3349, -122.009)));
    }

    #[test]
    fn reads_the_user_data_location() {
        let mut file = movie(&[boxed(b"udta", &user_data_text("-33.8688+151.2093/"))]);
        assert_eq!(gps_of(&mut file), Some((-33.8688, 151.2093)));
    }

    #[test]
    fn reads_the_item_list_location_in_a_full_box_meta() {
        let mut meta = vec![0u8; 4];
        meta.extend(boxed(b"hdlr", &[0u8; 25]));
        meta.extend(boxed(b"ilst", &boxed(&XYZ, &data("+48.8584+002.2945/"))));
        let mut file = movie(&[boxed(b"udta", &boxed(b"meta", &meta))]);
        assert_eq!(gps_of(&mut file), Some((48.8584, 2.2945)));
    }

    #[test]
    fn reads_degrees_and_minutes_and_seconds() {
        let close = |text: &[u8]| {
            let (lat, lon) = parse_iso6709(text).unwrap();
            (lat - 37.3349).abs() < 1e-9 && (lon + 122.009).abs() < 1e-9
        };
        assert!(close(b"+3720.094-12200.540/"));
        assert!(close(b"+372005.64-1220032.4CRSWGS_84/"));
        assert_eq!(parse_iso6709(b"+00.0000+000.0000/"), Some((0.0, 0.0)));
    }

    #[test]
    fn gives_no_location_for_a_movie_without_one_or_a_broken_one() {
        assert_eq!(gps_of(&mut movie(&[boxed(b"udta", b"x")])), None);
        assert_eq!(
            gps_of(&mut movie(&[boxed(b"udta", &user_data_text("somewhere"))])),
            None
        );
        assert_eq!(parse_iso6709(b"+3.3-122.0/"), None);
        assert_eq!(parse_iso6709(b"+37.3349/"), None);
        assert_eq!(parse_iso6709(b"37.3349-122.0090/"), None);
        assert_eq!(gps_of(&mut Cursor::new(b"not a movie".to_vec())), None);
    }
}
