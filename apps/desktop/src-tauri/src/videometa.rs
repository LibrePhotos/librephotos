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
}
