use std::ops::Range;

use crate::jpegmeta::{self, Tiff};

use super::LatLon;

const EXIF_ID: &[u8] = b"Exif\0\0";
const TAG_GPS_INFO: u16 = 0x8825;
const TYPE_BYTE: u16 = 1;
const TYPE_ASCII: u16 = 2;
const TYPE_LONG: u16 = 4;
const TYPE_RATIONAL: u16 = 5;
const SECOND_STEPS: u32 = 100_000;

struct Writer {
    d: Vec<u8>,
    le: bool,
}

impl Writer {
    fn u16(&mut self, v: u16) {
        let b = if self.le {
            v.to_le_bytes()
        } else {
            v.to_be_bytes()
        };
        self.d.extend_from_slice(&b);
    }

    fn u32(&mut self, v: u32) {
        let b = if self.le {
            v.to_le_bytes()
        } else {
            v.to_be_bytes()
        };
        self.d.extend_from_slice(&b);
    }

    fn put_u32(&mut self, at: usize, v: u32) {
        let b = if self.le {
            v.to_le_bytes()
        } else {
            v.to_be_bytes()
        };
        self.d[at..at + 4].copy_from_slice(&b);
    }

    fn entry(&mut self, tag: u16, typ: u16, count: u32, value: [u8; 4]) {
        self.u16(tag);
        self.u16(typ);
        self.u32(count);
        self.d.extend_from_slice(&value);
    }

    fn align(&mut self) {
        if self.d.len() % 2 == 1 {
            self.d.push(0);
        }
    }

    fn offset(&self) -> Result<u32, String> {
        u32::try_from(self.d.len()).map_err(|_| "the picture's EXIF block is too big".to_string())
    }
}

fn dms(value: f64) -> [(u32, u32); 3] {
    let steps = (value.abs() * 3600.0 * SECOND_STEPS as f64).round() as u64;
    let per_degree = 3600 * SECOND_STEPS as u64;
    let per_minute = 60 * SECOND_STEPS as u64;
    let degrees = steps / per_degree;
    let minutes = (steps % per_degree) / per_minute;
    let seconds = steps % per_minute;
    [
        (degrees as u32, 1),
        (minutes as u32, 1),
        (seconds as u32, SECOND_STEPS),
    ]
}

const GPS_ENTRIES: usize = 5;
const GPS_IFD_LEN: usize = 2 + GPS_ENTRIES * 12 + 4 + 6 * 8;

fn gps_ifd(at: LatLon, ifd: u32, le: bool) -> Vec<u8> {
    let mut w = Writer {
        d: Vec::with_capacity(GPS_IFD_LEN),
        le,
    };
    let data = ifd + (2 + GPS_ENTRIES * 12 + 4) as u32;
    let lat_ref = if at.lat < 0.0 { b'S' } else { b'N' };
    let lon_ref = if at.lon < 0.0 { b'W' } else { b'E' };
    let word = |v: u32| if le { v.to_le_bytes() } else { v.to_be_bytes() };
    w.u16(GPS_ENTRIES as u16);
    w.entry(0, TYPE_BYTE, 4, [2, 3, 0, 0]);
    w.entry(1, TYPE_ASCII, 2, [lat_ref, 0, 0, 0]);
    w.entry(2, TYPE_RATIONAL, 3, word(data));
    w.entry(3, TYPE_ASCII, 2, [lon_ref, 0, 0, 0]);
    w.entry(4, TYPE_RATIONAL, 3, word(data + 24));
    w.u32(0);
    for (n, d) in dms(at.lat).into_iter().chain(dms(at.lon)) {
        w.u32(n);
        w.u32(d);
    }
    w.d
}

fn append_gps_ifd(w: &mut Writer, at: LatLon) -> Result<u32, String> {
    w.align();
    let ifd = w.offset()?;
    let bytes = gps_ifd(at, ifd, w.le);
    w.d.extend_from_slice(&bytes);
    Ok(ifd)
}

fn type_size(typ: u16) -> Option<usize> {
    match typ {
        1 | 2 | 6 | 7 => Some(1),
        3 | 8 => Some(2),
        4 | 9 | 11 => Some(4),
        5 | 10 | 12 => Some(8),
        _ => None,
    }
}

fn overlaps(a: &Range<usize>, b: &Range<usize>) -> bool {
    a.start < b.end && b.start < a.end
}

fn gps_ranges(t: &Tiff, ifd: usize, keep: &[Range<usize>]) -> Vec<Range<usize>> {
    let Some(entries) = t.entries(ifd) else {
        return Vec::new();
    };
    let mut ranges = Vec::with_capacity(entries.len() + 1);
    ranges.push(ifd..ifd + 2 + entries.len() * 12 + 4);
    for e in &entries {
        let Some(size) = type_size(e.typ).and_then(|s| s.checked_mul(e.count as usize)) else {
            continue;
        };
        if size <= 4 {
            continue;
        }
        let Some(off) = t.u32(e.at + 8).map(|v| v as usize) else {
            continue;
        };
        let Some(end) = off.checked_add(size) else {
            continue;
        };
        ranges.push(off..end);
    }
    ranges.retain(|r| r.end <= t.d.len() && !keep.iter().any(|k| overlaps(r, k)));
    ranges.sort_by_key(|r| r.start);
    ranges
}

fn covers(ranges: &[Range<usize>], want: Range<usize>) -> bool {
    let mut reach = want.start;
    for r in ranges {
        if r.start > reach {
            break;
        }
        reach = reach.max(r.end);
        if reach >= want.end {
            return true;
        }
    }
    false
}

fn word_bytes(v: u32, le: bool) -> [u8; 4] {
    if le { v.to_le_bytes() } else { v.to_be_bytes() }
}

pub fn tiff_with_gps(tiff: &[u8], gps: Option<LatLon>) -> Result<Option<Vec<u8>>, String> {
    let t = Tiff::new(tiff).ok_or("the picture's EXIF block does not parse")?;
    let ifd0 = t
        .ifd0()
        .ok_or("the picture's EXIF block has no first directory")?;
    let entries = t
        .entries(ifd0)
        .ok_or("the picture's EXIF directory does not parse")?;
    let ifd0_span = ifd0..ifd0 + 2 + entries.len() * 12 + 4;
    let pointer = entries.iter().position(|e| t.tag(e.at) == TAG_GPS_INFO);
    if gps.is_none() && pointer.is_none() {
        return Ok(None);
    }
    let mut w = Writer {
        d: tiff.to_vec(),
        le: t.le,
    };
    let wiped = match pointer.and_then(|i| t.u32(entries[i].at + 8)) {
        Some(old) => gps_ranges(&t, old as usize, &[0..8, ifd0_span.clone()]),
        None => Vec::new(),
    };
    for r in &wiped {
        w.d[r.clone()].fill(0);
    }
    let gps_at = match gps {
        Some(at) => {
            let reuse = wiped
                .iter()
                .map(|r| r.start)
                .find(|&s| s % 2 == 0 && covers(&wiped, s..s + GPS_IFD_LEN));
            match reuse {
                Some(start) => {
                    let ifd =
                        u32::try_from(start).map_err(|_| "the picture's EXIF block is too big")?;
                    let bytes = gps_ifd(at, ifd, t.le);
                    w.d[start..start + GPS_IFD_LEN].copy_from_slice(&bytes);
                    Some(ifd)
                }
                None => Some(append_gps_ifd(&mut w, at)?),
            }
        }
        None => None,
    };
    match (pointer, gps_at) {
        (Some(i), Some(ifd)) => {
            let at = entries[i].at;
            w.d[at..at + 12].fill(0);
            let mut entry = Writer {
                d: Vec::new(),
                le: t.le,
            };
            entry.entry(TAG_GPS_INFO, TYPE_LONG, 1, word_bytes(ifd, t.le));
            w.d[at..at + 12].copy_from_slice(&entry.d);
        }
        (Some(i), None) => {
            let at = entries[i].at;
            let end = ifd0_span.end;
            w.d.copy_within(at + 12..end, at);
            w.d[end - 12..end].fill(0);
            let count = (entries.len() - 1) as u16;
            let b = if t.le {
                count.to_le_bytes()
            } else {
                count.to_be_bytes()
            };
            w.d[ifd0..ifd0 + 2].copy_from_slice(&b);
        }
        (None, Some(ifd)) => {
            let next = t
                .u32(ifd0_span.end - 4)
                .ok_or("the picture's EXIF directory is cut short")?;
            w.align();
            let new_ifd0 = w.offset()?;
            w.u16(
                u16::try_from(entries.len() + 1)
                    .map_err(|_| "too many EXIF entries".to_string())?,
            );
            let mut placed = false;
            for e in &entries {
                if !placed && t.tag(e.at) > TAG_GPS_INFO {
                    w.entry(TAG_GPS_INFO, TYPE_LONG, 1, word_bytes(ifd, t.le));
                    placed = true;
                }
                w.d.extend_from_slice(&tiff[e.at..e.at + 12]);
            }
            if !placed {
                w.entry(TAG_GPS_INFO, TYPE_LONG, 1, word_bytes(ifd, t.le));
            }
            w.u32(next);
            w.d[ifd0_span].fill(0);
            w.put_u32(4, new_ifd0);
        }
        (None, None) => return Ok(None),
    }
    Ok(Some(w.d))
}

fn new_exif(at: LatLon) -> Result<Vec<u8>, String> {
    let mut w = Writer {
        d: vec![b'M', b'M', 0, 42, 0, 0, 0, 8],
        le: false,
    };
    w.u16(1);
    let gps_at = 8 + 2 + 12 + 4;
    w.entry(TAG_GPS_INFO, TYPE_LONG, 1, (gps_at as u32).to_be_bytes());
    w.u32(0);
    let written = append_gps_ifd(&mut w, at)?;
    debug_assert_eq!(written as usize, gps_at);
    Ok(w.d)
}

fn app1(tiff: &[u8]) -> Result<Vec<u8>, String> {
    let len = 2 + EXIF_ID.len() + tiff.len();
    let len = u16::try_from(len)
        .map_err(|_| "the picture's EXIF block would not fit in one JPEG block".to_string())?;
    let mut seg = vec![0xFF, 0xE1];
    seg.extend_from_slice(&len.to_be_bytes());
    seg.extend_from_slice(EXIF_ID);
    seg.extend_from_slice(tiff);
    Ok(seg)
}

pub fn jpeg_with_gps(jpeg: &[u8], gps: Option<LatLon>) -> Result<Option<Vec<u8>>, String> {
    if let Some(at) = gps
        && !at.is_valid()
    {
        return Err(format!("not a position: {}, {}", at.lat, at.lon));
    }
    let segs = jpegmeta::segments(jpeg).ok_or("not a JPEG file")?;
    let exif = segs
        .iter()
        .find(|s| s.marker == 0xE1 && jpeg[s.payload.clone()].starts_with(EXIF_ID));
    let (cut, seg) = match exif {
        Some(s) => {
            let tiff = &jpeg[s.payload.start + EXIF_ID.len()..s.payload.end];
            match tiff_with_gps(tiff, gps)? {
                Some(new_tiff) => (s.start..s.end(), app1(&new_tiff)?),
                None => return Ok(None),
            }
        }
        None => {
            let Some(at) = gps else { return Ok(None) };
            let pos = segs
                .iter()
                .find(|s| s.marker != 0xE0)
                .map_or(2, |s| s.start);
            (pos..pos, app1(&new_exif(at)?)?)
        }
    };
    let mut out = Vec::with_capacity(jpeg.len() + seg.len());
    out.extend_from_slice(&jpeg[..cut.start]);
    out.extend_from_slice(&seg);
    out.extend_from_slice(&jpeg[cut.end..]);
    Ok(Some(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn exif_gps(jpeg: &[u8]) -> Option<(f64, f64)> {
        let exif = exif::Reader::new()
            .read_from_container(&mut std::io::Cursor::new(jpeg))
            .ok()?;
        let coord = |tag, reference| -> Option<f64> {
            let f = exif.get_field(tag, exif::In::PRIMARY)?;
            let exif::Value::Rational(v) = &f.value else {
                return None;
            };
            let r = exif
                .get_field(reference, exif::In::PRIMARY)?
                .display_value()
                .to_string();
            let deg = v[0].to_f64() + v[1].to_f64() / 60.0 + v[2].to_f64() / 3600.0;
            Some(if r.starts_with('S') || r.starts_with('W') {
                -deg
            } else {
                deg
            })
        };
        Some((
            coord(exif::Tag::GPSLatitude, exif::Tag::GPSLatitudeRef)?,
            coord(exif::Tag::GPSLongitude, exif::Tag::GPSLongitudeRef)?,
        ))
    }

    fn tiny_jpeg(app1: Option<Vec<u8>>) -> Vec<u8> {
        let mut j = vec![0xFF, 0xD8, 0xFF, 0xE0, 0, 16];
        j.extend_from_slice(b"JFIF\0\x01\x01\0\0\x01\0\x01\0\0");
        if let Some(seg) = app1 {
            j.extend_from_slice(&seg);
        }
        j.extend_from_slice(&[0xFF, 0xDA, 0, 2, 1, 2, 3, 0xFF, 0xD9]);
        j
    }

    #[test]
    fn a_picture_without_exif_gets_a_position() {
        let jpeg = tiny_jpeg(None);
        let at = LatLon {
            lat: -33.8568,
            lon: 151.2153,
        };
        let out = jpeg_with_gps(&jpeg, Some(at)).unwrap().unwrap();
        let (lat, lon) = exif_gps(&out).unwrap();
        assert!((lat - at.lat).abs() < 1e-7 && (lon - at.lon).abs() < 1e-7);
        assert!(out.ends_with(&[0xFF, 0xDA, 0, 2, 1, 2, 3, 0xFF, 0xD9]));
        assert_eq!(jpeg_with_gps(&jpeg, None).unwrap(), None);
    }

    #[test]
    fn an_orientation_and_the_rest_of_the_exif_stay() {
        let jpeg = tiny_jpeg(Some(jpegmeta::orientation_app1(6)));
        let at = LatLon {
            lat: 46.0207,
            lon: 7.7591,
        };
        let out = jpeg_with_gps(&jpeg, Some(at)).unwrap().unwrap();
        let head = jpegmeta::parse_head(&out).unwrap();
        assert_eq!(head.orientation, 6);
        let (lat, lon) = exif_gps(&out).unwrap();
        assert!((lat - at.lat).abs() < 1e-7 && (lon - at.lon).abs() < 1e-7);
        let moved = jpeg_with_gps(
            &out,
            Some(LatLon {
                lat: 10.5,
                lon: -20.25,
            }),
        )
        .unwrap()
        .unwrap();
        assert_eq!(exif_gps(&moved), Some((10.5, -20.25)));
        assert_eq!(jpegmeta::parse_head(&moved).unwrap().orientation, 6);
        let cleared = jpeg_with_gps(&moved, None).unwrap().unwrap();
        assert_eq!(exif_gps(&cleared), None);
        assert_eq!(jpegmeta::parse_head(&cleared).unwrap().orientation, 6);
        assert_eq!(jpeg_with_gps(&cleared, None).unwrap(), None);
    }

    #[test]
    fn little_endian_exif_is_written_little_endian() {
        let mut tiff = vec![b'I', b'I', 42, 0, 8, 0, 0, 0, 1, 0];
        tiff.extend_from_slice(&0x0112u16.to_le_bytes());
        tiff.extend_from_slice(&3u16.to_le_bytes());
        tiff.extend_from_slice(&1u32.to_le_bytes());
        tiff.extend_from_slice(&[3, 0, 0, 0]);
        tiff.extend_from_slice(&0u32.to_le_bytes());
        let jpeg = tiny_jpeg(Some(app1(&tiff).unwrap()));
        let out = jpeg_with_gps(
            &jpeg,
            Some(LatLon {
                lat: 0.5,
                lon: 0.25,
            }),
        )
        .unwrap()
        .unwrap();
        assert_eq!(exif_gps(&out), Some((0.5, 0.25)));
        assert_eq!(jpegmeta::parse_head(&out).unwrap().orientation, 3);
    }

    #[test]
    fn a_bad_position_is_refused() {
        let jpeg = tiny_jpeg(None);
        assert!(
            jpeg_with_gps(
                &jpeg,
                Some(LatLon {
                    lat: 91.0,
                    lon: 0.0
                })
            )
            .is_err()
        );
        assert!(
            jpeg_with_gps(
                &jpeg,
                Some(LatLon {
                    lat: f64::NAN,
                    lon: 0.0
                })
            )
            .is_err()
        );
        assert!(jpeg_with_gps(b"not a jpeg", None).is_err());
    }

    fn rationals_be(value: f64) -> Vec<u8> {
        dms(value)
            .into_iter()
            .flat_map(|(n, d)| n.to_be_bytes().into_iter().chain(d.to_be_bytes()))
            .collect()
    }

    fn contains(hay: &[u8], needle: &[u8]) -> bool {
        hay.windows(needle.len()).any(|w| w == needle)
    }

    #[test]
    fn moving_and_removing_leave_no_old_position_and_no_growth() {
        let jpeg = tiny_jpeg(Some(jpegmeta::orientation_app1(6)));
        let first = LatLon {
            lat: 46.0207,
            lon: 7.7591,
        };
        let second = LatLon {
            lat: -33.8568,
            lon: 151.2153,
        };
        let set = jpeg_with_gps(&jpeg, Some(first)).unwrap().unwrap();
        let moved = jpeg_with_gps(&set, Some(second)).unwrap().unwrap();
        assert_eq!(moved.len(), set.len());
        assert!(!contains(&moved, &rationals_be(first.lat)));
        assert!(!contains(&moved, &rationals_be(first.lon)));
        let again = jpeg_with_gps(&moved, Some(first)).unwrap().unwrap();
        assert_eq!(again.len(), set.len());
        let cleared = jpeg_with_gps(&again, None).unwrap().unwrap();
        assert_eq!(cleared.len(), set.len());
        assert_eq!(exif_gps(&cleared), None);
        assert!(!contains(&cleared, &rationals_be(first.lat)));
        assert!(!contains(&cleared, &rationals_be(first.lon)));
        assert_eq!(jpegmeta::parse_head(&cleared).unwrap().orientation, 6);
    }

    fn camera_tiff() -> Vec<u8> {
        let mut t = vec![b'M', b'M', 0, 42, 0, 0, 0, 8];
        let entry = |t: &mut Vec<u8>, tag: u16, typ: u16, count: u32, value: u32| {
            t.extend_from_slice(&tag.to_be_bytes());
            t.extend_from_slice(&typ.to_be_bytes());
            t.extend_from_slice(&count.to_be_bytes());
            t.extend_from_slice(&value.to_be_bytes());
        };
        let gps = 8 + 2 + 2 * 12 + 4;
        t.extend_from_slice(&2u16.to_be_bytes());
        entry(&mut t, 0x0112, 3, 1, 3 << 16);
        entry(&mut t, TAG_GPS_INFO, TYPE_LONG, 1, gps);
        t.extend_from_slice(&0u32.to_be_bytes());
        let data = gps + 2 + 6 * 12 + 4;
        t.extend_from_slice(&6u16.to_be_bytes());
        entry(
            &mut t,
            1,
            TYPE_ASCII,
            2,
            u32::from_be_bytes([b'N', 0, 0, 0]),
        );
        entry(&mut t, 2, TYPE_RATIONAL, 3, data);
        entry(
            &mut t,
            3,
            TYPE_ASCII,
            2,
            u32::from_be_bytes([b'E', 0, 0, 0]),
        );
        entry(&mut t, 4, TYPE_RATIONAL, 3, data + 24);
        entry(&mut t, 5, TYPE_BYTE, 1, 0);
        entry(&mut t, 6, TYPE_RATIONAL, 1, data + 48);
        t.extend_from_slice(&0u32.to_be_bytes());
        t.extend_from_slice(&rationals_be(52.52));
        t.extend_from_slice(&rationals_be(13.405));
        t.extend_from_slice(&1234u32.to_be_bytes());
        t.extend_from_slice(&10u32.to_be_bytes());
        t
    }

    #[test]
    fn a_camera_position_and_its_altitude_are_wiped() {
        let jpeg = tiny_jpeg(Some(app1(&camera_tiff()).unwrap()));
        let (lat, lon) = exif_gps(&jpeg).unwrap();
        assert!((lat - 52.52).abs() < 1e-7 && (lon - 13.405).abs() < 1e-7);
        let altitude = [1234u32.to_be_bytes(), 10u32.to_be_bytes()].concat();
        assert!(contains(&jpeg, &altitude));
        let cleared = jpeg_with_gps(&jpeg, None).unwrap().unwrap();
        assert_eq!(cleared.len(), jpeg.len());
        assert_eq!(exif_gps(&cleared), None);
        assert!(!contains(&cleared, &altitude));
        assert!(!contains(&cleared, &rationals_be(52.52)));
        assert_eq!(jpegmeta::parse_head(&cleared).unwrap().orientation, 3);
        let at = LatLon {
            lat: 10.5,
            lon: -20.25,
        };
        let moved = jpeg_with_gps(&jpeg, Some(at)).unwrap().unwrap();
        assert_eq!(moved.len(), jpeg.len());
        assert_eq!(exif_gps(&moved), Some((10.5, -20.25)));
        assert!(!contains(&moved, &altitude));
        let exif = exif::Reader::new()
            .read_from_container(&mut std::io::Cursor::new(&moved))
            .unwrap();
        assert!(
            exif.get_field(exif::Tag::GPSAltitude, exif::In::PRIMARY)
                .is_none()
        );
    }

    #[test]
    fn seconds_carry_into_minutes_and_degrees() {
        assert_eq!(dms(10.999_999_999_9), [(11, 1), (0, 1), (0, SECOND_STEPS)]);
        assert_eq!(dms(-0.5), [(0, 1), (30, 1), (0, SECOND_STEPS)]);
    }
}
