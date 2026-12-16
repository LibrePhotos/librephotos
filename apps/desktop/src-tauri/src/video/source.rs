use std::io::{self, Read, Seek, SeekFrom};

const BLOCK: usize = 16 * 1024;
const MAX_READ: u64 = 32 * 1024 * 1024;

pub struct Source<R> {
    inner: R,
    len: u64,
    start: u64,
    block: Vec<u8>,
    left: u64,
}

impl<R: Read + Seek> Source<R> {
    pub fn new(mut inner: R) -> io::Result<Source<R>> {
        let len = inner.seek(SeekFrom::End(0))?;
        Ok(Source {
            inner,
            len,
            start: 0,
            block: Vec::new(),
            left: MAX_READ,
        })
    }

    pub fn len(&self) -> u64 {
        self.len
    }

    pub fn bytes_read(&self) -> u64 {
        MAX_READ - self.left
    }

    fn holds(&self, at: u64, end: u64) -> bool {
        at >= self.start && end <= self.start + self.block.len() as u64
    }

    pub fn bytes(&mut self, at: u64, count: usize) -> io::Result<Option<&[u8]>> {
        let Some(end) = at.checked_add(count as u64).filter(|&e| e <= self.len) else {
            return Ok(None);
        };
        if !self.holds(at, end) {
            let want = (count.max(BLOCK) as u64).min(self.len - at);
            if want > self.left {
                return Ok(None);
            }
            self.left -= want;
            self.block.clear();
            self.inner.seek(SeekFrom::Start(at))?;
            let mut fresh = vec![0u8; want as usize];
            self.inner.read_exact(&mut fresh)?;
            self.start = at;
            self.block = fresh;
        }
        let from = (at - self.start) as usize;
        Ok(self.block.get(from..from + count))
    }

    pub fn range(&mut self, at: u64, end: u64, max: usize) -> io::Result<Option<Vec<u8>>> {
        match end.checked_sub(at) {
            Some(n) if n <= max as u64 => Ok(self.bytes(at, n as usize)?.map(<[u8]>::to_vec)),
            _ => Ok(None),
        }
    }

    pub fn start_of(&mut self, at: u64, end: u64, max: usize) -> io::Result<Option<Vec<u8>>> {
        let cut = end.min(at.saturating_add(max as u64));
        self.range(at, cut, max)
    }
}

pub fn be16(b: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_be_bytes(
        b.get(at..at.checked_add(2)?)?.try_into().ok()?,
    ))
}

pub fn be32(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(
        b.get(at..at.checked_add(4)?)?.try_into().ok()?,
    ))
}

pub fn be64(b: &[u8], at: usize) -> Option<u64> {
    Some(u64::from_be_bytes(
        b.get(at..at.checked_add(8)?)?.try_into().ok()?,
    ))
}

pub fn le16(b: &[u8], at: usize) -> Option<u16> {
    be16(b, at).map(u16::swap_bytes)
}

pub fn le32(b: &[u8], at: usize) -> Option<u32> {
    be32(b, at).map(u32::swap_bytes)
}

const MAX_TEXT_CHARS: usize = 200;

pub fn clean_text(bytes: &[u8]) -> Option<String> {
    let cut = bytes.iter().position(|&b| b == 0).unwrap_or(bytes.len());
    let decoded = match std::str::from_utf8(&bytes[..cut]) {
        Ok(text) => text.to_string(),
        Err(_) => bytes[..cut].iter().map(|&b| char::from(b)).collect(),
    };
    let shown: String = decoded
        .chars()
        .filter(|c| !c.is_control())
        .take(MAX_TEXT_CHARS)
        .collect();
    let shown = shown.trim();
    (!shown.is_empty()).then(|| shown.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn answers_nothing_past_the_end() {
        let mut s = Source::new(Cursor::new(vec![7u8; 100])).unwrap();
        assert_eq!(s.bytes(90, 10).unwrap(), Some(&[7u8; 10][..]));
        assert_eq!(s.bytes(91, 10).unwrap(), None);
        assert_eq!(s.bytes(u64::MAX, 10).unwrap(), None);
        assert_eq!(s.range(10, 5, 100).unwrap(), None);
        assert_eq!(s.range(0, 50, 49).unwrap(), None);
        assert_eq!(s.start_of(0, 50, 4).unwrap(), Some(vec![7u8; 4]));
    }

    #[test]
    fn stops_reading_at_its_limit() {
        struct Endless(u64);
        impl Read for Endless {
            fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
                buf.fill(1);
                Ok(buf.len())
            }
        }
        impl Seek for Endless {
            fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
                if let SeekFrom::Start(at) = to {
                    self.0 = at;
                }
                Ok(1 << 40)
            }
        }
        let mut s = Source::new(Endless(0)).unwrap();
        let mut at = 0;
        while s.bytes(at, 8).unwrap().is_some() {
            at += 1 << 20;
        }
        assert!(s.bytes_read() <= MAX_READ);
        assert_eq!(s.bytes(at, 8).unwrap(), None);
    }

    #[test]
    fn cleans_text_it_was_given() {
        assert_eq!(clean_text(b"  Apple \0junk").as_deref(), Some("Apple"));
        assert_eq!(clean_text(b"\0\0"), None);
        assert_eq!(clean_text(b"L\xfcbeck").as_deref(), Some("Lübeck"));
        assert_eq!(
            clean_text(&[b'x'; 5000]).map(|t| t.len()),
            Some(MAX_TEXT_CHARS)
        );
        assert_eq!(clean_text(b"a\x1b[31mb").as_deref(), Some("a[31mb"));
    }
}
