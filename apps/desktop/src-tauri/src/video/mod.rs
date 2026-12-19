mod avi;
pub mod iso;
mod makers;
mod matroska;
mod sony;
mod source;
mod when;

use std::fs::File;
use std::io::{self, Read, Seek};
use std::path::Path;

use jiff::tz::TimeZone;

use source::Source;
pub use when::When;

const MAX_DURATION_MS: u64 = 7 * 24 * 60 * 60 * 1000;
const MAX_SIDE: u32 = 1 << 16;

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Camera {
    pub make: Option<String>,
    pub model: Option<String>,
    pub lens: Option<String>,
    pub serial: Option<String>,
    pub software: Option<String>,
    pub exposure_s: Option<f64>,
    pub f_number: Option<f64>,
    pub iso: Option<u32>,
    pub focal_mm: Option<f64>,
    pub focal_35mm: Option<u32>,
    pub taken: Option<When>,
    pub gps: Option<(f64, f64)>,
}

impl Camera {
    fn or(self, other: Camera) -> Camera {
        let same_camera =
            self.model.is_none() || other.model.is_none() || self.model == other.model;
        Camera {
            make: self.make.or(other.make),
            model: self.model.or(other.model),
            lens: self.lens.or(other.lens),
            serial: self.serial.or(other.serial.filter(|_| same_camera)),
            software: self.software.or(other.software),
            exposure_s: self.exposure_s.or(other.exposure_s),
            f_number: self.f_number.or(other.f_number),
            iso: self.iso.or(other.iso),
            focal_mm: self.focal_mm.or(other.focal_mm),
            focal_35mm: self.focal_35mm.or(other.focal_35mm),
            taken: self.taken.or(other.taken),
            gps: self.gps.or(other.gps),
        }
    }
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct VideoMeta {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub duration_ms: Option<u64>,
    pub codec: Option<String>,
    pub camera: Camera,
    pub exif: Vec<Vec<u8>>,
    pub xmp: Option<String>,
}

impl VideoMeta {
    fn set_size(&mut self, width: u32, height: u32) {
        if (1..=MAX_SIDE).contains(&width) && (1..=MAX_SIDE).contains(&height) {
            (self.width, self.height) = (Some(width), Some(height));
        }
    }
}

fn duration_ms(units: f64, per_second: f64) -> Option<u64> {
    let ms = units / per_second * 1000.0;
    (ms.is_finite() && ms >= 1.0 && ms <= MAX_DURATION_MS as f64).then_some(ms as u64)
}

fn known_codec(fourcc: &[u8]) -> Option<&'static str> {
    let lower = fourcc.to_ascii_lowercase();
    Some(match lower.as_slice() {
        b"avc1" | b"avc3" | b"h264" | b"x264" | b"ai12" | b"ai15" | b"ai5q" | b"dva1" => "h264",
        b"hvc1" | b"hev1" | b"hevc" | b"h265" | b"x265" | b"dvh1" | b"dvhe" => "hevc",
        b"av01" => "av1",
        b"vp08" | b"vp80" => "vp8",
        b"vp09" | b"vp90" => "vp9",
        b"mp4v" | b"xvid" | b"divx" | b"dx50" | b"fmp4" | b"mp4s" => "mpeg4",
        b"apch" | b"apcn" | b"apcs" | b"apco" | b"ap4h" | b"ap4x" | b"aprn" | b"aprh" => "prores",
        b"mjpg" | b"jpeg" | b"mjpa" | b"mjpb" => "mjpeg",
        b"s263" | b"h263" => "h263",
        b"m2v1" | b"mpg2" | b"mp2v" => "mpeg2video",
        b"avdn" | b"avdh" => "dnxhd",
        b"cfhd" => "cfhd",
        b"dvsd" | b"dvcp" | b"dvc " => "dvvideo",
        [b'h', b'd', b'v', _] | [b'x', b'd', b'v' | b'5' | b'h', _] => "mpeg2video",
        _ => return None,
    })
}

fn codec_name(fourcc: &[u8]) -> Option<String> {
    if let Some(known) = known_codec(fourcc) {
        return Some(known.to_string());
    }
    let text = std::str::from_utf8(fourcc)
        .ok()?
        .trim()
        .to_ascii_lowercase();
    (text.len() >= 3 && text.bytes().all(|b| b.is_ascii_alphanumeric())).then_some(text)
}

fn read_from<R: Read + Seek>(ext: &str, inner: R, tz: &TimeZone) -> io::Result<VideoMeta> {
    let mut source = Source::new(inner)?;
    match ext {
        "mp4" | "m4v" | "mov" => iso::read(&mut source, tz),
        "webm" | "mkv" => matroska::read(&mut source, tz),
        "avi" => avi::read(&mut source, tz),
        _ => Ok(VideoMeta::default()),
    }
}

pub fn read(path: &Path) -> io::Result<VideoMeta> {
    read_from(
        &crate::formats::ext_of(path),
        File::open(path)?,
        &TimeZone::system(),
    )
}

#[cfg(test)]
mod tests;
