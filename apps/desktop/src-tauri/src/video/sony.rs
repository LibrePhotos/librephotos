use std::io::{self, Read, Seek};

use jiff::tz::TimeZone;

use super::Camera;
use super::iso::{Atom, atoms, sample_table};
use super::source::{Source, be16, be32, clean_text};
use super::when;
use crate::xmp::xml::Doc;

const MAX_DOCUMENT: usize = 256 * 1024;
const MAX_SAMPLE: usize = 64 * 1024;

pub fn document<R: Read + Seek>(
    s: &mut Source<R>,
    meta: &Atom,
    camera: &mut Camera,
    tz: &TimeZone,
) -> io::Result<()> {
    let Some(xml) = atoms(s, meta.body + 4, meta.end, 64)?
        .into_iter()
        .find(|a| &a.kind == b"xml ")
    else {
        return Ok(());
    };
    let text = s
        .range(xml.body, xml.end, MAX_DOCUMENT)?
        .and_then(|b| String::from_utf8(b).ok());
    if let Some(text) = text {
        read_document(text.trim_matches('\0'), camera, tz);
    }
    Ok(())
}

fn read_document(text: &str, camera: &mut Camera, tz: &TimeZone) {
    let Ok(doc) = Doc::parse(text) else {
        return;
    };
    for element in &doc.elements {
        let attr = |name: &str| {
            let found = element.attrs.iter().find(|a| a.name == name)?;
            clean_text(found.value().as_bytes())
        };
        match element.local() {
            "Device" => {
                camera.make = attr("manufacturer");
                camera.model = attr("modelName");
                camera.serial = attr("serialNo").filter(|n| n != "4294967295");
            }
            "Lens" => camera.lens = attr("modelName").filter(|l| !l.starts_with("---")),
            "CreationDate" => camera.taken = attr("value").and_then(|v| when::parse(&v, tz)),
            _ => {}
        }
    }
}

pub fn first_sample<R: Read + Seek>(
    s: &mut Source<R>,
    table: &Atom,
    camera: &mut Camera,
) -> io::Result<()> {
    if let Some((at, size)) = sample_table(s, table)?
        && let Some(end) = at.checked_add(size)
        && let Some(sample) = s.start_of(at, end, MAX_SAMPLE)?
    {
        timed_metadata(&sample, camera);
    }
    Ok(())
}

fn rational(value: &[u8], at: usize) -> Option<f64> {
    let (n, d) = (be32(value, at)?, be32(value, at + 4)?);
    (d > 0).then(|| f64::from(n) / f64::from(d))
}

fn degrees(value: &[u8]) -> Option<f64> {
    Some(rational(value, 0)? + rational(value, 8)? / 60.0 + rational(value, 16)? / 3600.0)
}

#[derive(Default)]
struct Position {
    south: bool,
    west: bool,
    lat: Option<f64>,
    lon: Option<f64>,
}

impl Position {
    fn gps(&self) -> Option<(f64, f64)> {
        let (lat, lon) = (self.lat?, self.lon?);
        let signed = |v: f64, negative: bool| if negative { -v } else { v };
        (lat <= 90.0 && lon <= 180.0 && (lat, lon) != (0.0, 0.0))
            .then(|| (signed(lat, self.south), signed(lon, self.west)))
    }
}

const FIXED_RECORD: u16 = 0x060e;
const CONTAINER: u16 = 0x8300;

fn timed_metadata(sample: &[u8], camera: &mut Camera) {
    let Some(mut at) = be16(sample, 0).map(usize::from) else {
        return;
    };
    let mut position = Position::default();
    while let Some(tag) = be16(sample, at).filter(|&t| t != 0) {
        if tag == FIXED_RECORD {
            at += 16;
            continue;
        }
        let Some(len) = be16(sample, at + 2).map(usize::from) else {
            break;
        };
        at += 4;
        if tag == CONTAINER {
            continue;
        }
        let Some(value) = sample.get(at..at + len) else {
            break;
        };
        let positive = |v: f64| (v.is_finite() && v > 0.0).then_some(v);
        match tag {
            0x8000 => {
                camera.f_number = be16(value, 0)
                    .filter(|&v| v > 0)
                    .map(|v| 2f64.powf(8.0 - f64::from(v) / 8192.0))
                    .and_then(positive);
            }
            0x8109 => camera.exposure_s = rational(value, 0).and_then(positive),
            0x810b => camera.iso = be16(value, 0).filter(|&v| v > 0).map(u32::from),
            0x8114 if camera.model.is_none() => {
                let text = clean_text(value).unwrap_or_default();
                let mut words = text.split_whitespace().map(str::to_string);
                camera.model = words.next();
                camera.serial = camera.serial.take().or(words.next());
                if camera.model.is_some() {
                    camera.make.get_or_insert_with(|| "Sony".into());
                }
            }
            0x8501 => position.south = value.first() == Some(&b'S'),
            0x8502 => position.lat = degrees(value),
            0x8503 => position.west = value.first() == Some(&b'W'),
            0x8504 => position.lon = degrees(value),
            _ => {}
        }
        at += len;
    }
    camera.gps = position.gps().or(camera.gps);
}

#[cfg(test)]
mod tests {
    use super::*;

    const DOCUMENT: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<NonRealTimeMeta xmlns="urn:schemas-professionalDisc:nonRealTimeMeta:ver.2.00" lastUpdate="2023-05-01T12:34:56+09:00">
  <Duration value="300"/>
  <CreationDate value="2023-05-01T12:34:56+09:00"/>
  <Device manufacturer="Sony" modelName="ILCE-7M4" serialNo="4294967295"/>
  <Lens modelName="FE 24-70mm F2.8 GM"/>
</NonRealTimeMeta>"#;

    #[test]
    fn reads_the_document_sony_cameras_write() {
        let mut camera = Camera::default();
        read_document(DOCUMENT, &mut camera, &TimeZone::UTC);
        assert_eq!(camera.make.as_deref(), Some("Sony"));
        assert_eq!(camera.model.as_deref(), Some("ILCE-7M4"));
        assert_eq!(camera.lens.as_deref(), Some("FE 24-70mm F2.8 GM"));
        assert_eq!(camera.serial, None);
        let taken = camera.taken.unwrap();
        assert_eq!(taken.local, "2023-05-01T12:34:56");
        assert_eq!(taken.zone.as_deref(), Some("+09:00"));
    }

    fn record(tag: u16, value: &[u8]) -> Vec<u8> {
        let mut out = tag.to_be_bytes().to_vec();
        out.extend(u16::try_from(value.len()).unwrap().to_be_bytes());
        out.extend(value);
        out
    }

    fn rationals(parts: &[(u32, u32)]) -> Vec<u8> {
        parts
            .iter()
            .flat_map(|(n, d)| [n.to_be_bytes(), d.to_be_bytes()].concat())
            .collect()
    }

    #[test]
    fn reads_the_first_frame_of_the_timed_metadata() {
        let mut inner = record(0x8000, &(6 * 8192u16).to_be_bytes());
        inner.extend(record(0x8109, &rationals(&[(1, 50)])));
        inner.extend(record(0x810b, &800u16.to_be_bytes()));
        inner.extend(record(0x8114, b"ILCE-7SM3 5072108"));
        inner.extend(record(0x8501, b"N"));
        inner.extend(record(0x8502, &rationals(&[(35, 1), (30, 1), (0, 1)])));
        inner.extend(record(0x8503, b"E"));
        inner.extend(record(0x8504, &rationals(&[(139, 1), (45, 1), (0, 1)])));
        let mut sample = 0x1cu16.to_be_bytes().to_vec();
        sample.resize(0x1c, 0);
        sample.extend(FIXED_RECORD.to_be_bytes());
        sample.extend([0u8; 14]);
        sample.extend(record(CONTAINER, &inner));
        sample.extend([0, 0]);
        let mut camera = Camera::default();
        timed_metadata(&sample, &mut camera);
        assert_eq!(camera.f_number, Some(4.0));
        assert_eq!(camera.exposure_s, Some(0.02));
        assert_eq!(camera.iso, Some(800));
        assert_eq!(camera.make.as_deref(), Some("Sony"));
        assert_eq!(camera.model.as_deref(), Some("ILCE-7SM3"));
        assert_eq!(camera.serial.as_deref(), Some("5072108"));
        assert_eq!(camera.gps, Some((35.5, 139.75)));
        for cut in 0..sample.len() {
            timed_metadata(&sample[..cut], &mut Camera::default());
        }
    }
}
