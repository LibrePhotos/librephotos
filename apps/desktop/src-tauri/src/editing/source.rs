use std::path::Path;

use flashraw::{Demosaic, OutputFormat, RawPixelData};
use moxcms::{ColorProfile, DataColorSpace, Layout, TransformOptions};
use rayon::prelude::*;
use serde_json::json;

use super::render::Source;
use super::spatial::{Picture, area_resize};
use crate::decode;
use crate::formats::{FileKind, ext_of, kind_of_ext};
use crate::orient;
use crate::pixels::{PixFmt, Pixels};

pub const RAW_BASE_GAIN: f64 = 1.4;
const SRGB8_FILE_EDGE: u32 = 2560;
const LINEAR16_FILE_EDGE: u32 = 2048;
const FILE_VERSION: u8 = 1;
const FILE_JPEG_QUALITY: u8 = 95;

pub struct Loaded {
    pub source: Source,
    pub full: (u32, u32),
}

pub fn editable(path: &Path) -> bool {
    matches!(
        kind_of_ext(&ext_of(path)),
        Some(FileKind::Raw | FileKind::Image)
    )
}

fn is_raw(path: &Path) -> bool {
    kind_of_ext(&ext_of(path)) == Some(FileKind::Raw)
}

pub fn load(path: &Path, long_edge: Option<u32>) -> Result<Loaded, String> {
    if is_raw(path) {
        load_raw(path, long_edge)
    } else if editable(path) {
        load_picture(path, long_edge)
    } else {
        Err("this kind of file cannot be edited".into())
    }
}

pub fn full_size(path: &Path) -> Result<(u32, u32), String> {
    if is_raw(path) {
        let raw = flashraw::FlashRaw::open_path(path).map_err(|e| format!("FlashRaw: {e}"))?;
        let crop = raw.frame_info().crop;
        let orientation = raw.metadata().orientation as u16;
        return Ok(orient::oriented_dims(crop.width, crop.height, orientation));
    }
    let (width, height) = crate::info::image_dims(path, &ext_of(path))
        .ok_or_else(|| format!("{} has no readable size", path.display()))?;
    let (bw, bh) = crate::pixels::full_box(width, height);
    Ok(crate::pixels::fit(width, height, bw, bh))
}

fn upright<T: Copy + Send + Sync>(picture: Picture<T>, orientation: u16) -> Picture<T> {
    if !(2..=8).contains(&orientation) {
        return picture;
    }
    let (w, h) = (picture.width as usize, picture.height as usize);
    let (width, height) = orient::oriented_dims(picture.width, picture.height, orientation);
    let from = |x: usize, y: usize| match orientation {
        2 => (w - 1 - x, y),
        3 => (w - 1 - x, h - 1 - y),
        4 => (x, h - 1 - y),
        5 => (y, x),
        6 => (y, h - 1 - x),
        7 => (w - 1 - y, h - 1 - x),
        _ => (w - 1 - y, x),
    };
    let data = (0..height as usize)
        .into_par_iter()
        .flat_map_iter(|y| {
            let data = &picture.data;
            (0..width as usize).map(move |x| {
                let (sx, sy) = from(x, y);
                data[sy * w + sx]
            })
        })
        .collect();
    Picture {
        width,
        height,
        data,
    }
}

fn within(width: u32, height: u32, long_edge: u32) -> Option<(u32, u32)> {
    let long = width.max(height);
    if long <= long_edge {
        return None;
    }
    let factor = f64::from(long_edge) / f64::from(long);
    let side = |v: u32| ((f64::from(v) * factor).round_ties_even() as u32).max(1);
    Some((side(width), side(height)))
}

fn load_raw(path: &Path, long_edge: Option<u32>) -> Result<Loaded, String> {
    let raw = flashraw::FlashRaw::open_path(path).map_err(|e| format!("FlashRaw: {e}"))?;
    let crop = raw.frame_info().crop;
    let half = long_edge.is_some_and(|edge| 2 * edge <= crop.width.max(crop.height));
    let frame = raw
        .decode(flashraw::DecodeOptions {
            output: OutputFormat::LinearRgb16,
            demosaic: if half {
                Demosaic::HalfSize
            } else {
                Demosaic::Auto
            },
            ..Default::default()
        })
        .map_err(|e| format!("FlashRaw develop: {e}"))?;
    let orientation = frame.orientation as u16;
    let full = orient::oriented_dims(crop.width, crop.height, orientation);
    let (width, height) = (frame.width, frame.height);
    let RawPixelData::U16(samples) = frame.data else {
        return Err("FlashRaw returned no 16-bit pixels".into());
    };
    if frame.cpp != 3 || samples.len() != width as usize * height as usize * 3 {
        return Err("FlashRaw returned an unexpected buffer size".into());
    }
    let data = samples.as_chunks::<3>().0.to_vec();
    let mut linear = upright(
        Picture {
            width,
            height,
            data,
        },
        orientation,
    );
    if let Some((width, height)) =
        long_edge.and_then(|edge| within(linear.width, linear.height, edge))
    {
        linear = area_resize(&linear, width, height);
    }
    let table: Vec<u16> = (0..=65535u32)
        .map(|v| (f64::from(v) * 65535.0).sqrt().round_ties_even() as u16)
        .collect();
    linear
        .data
        .par_iter_mut()
        .for_each(|p| *p = p.map(|v| table[usize::from(v)]));
    Ok(Loaded {
        source: Source::Linear16 {
            picture: linear,
            max: RAW_BASE_GAIN,
        },
        full,
    })
}

fn over_white(p: &[u8; 4]) -> [u8; 3] {
    let a = u32::from(p[3]);
    [p[0], p[1], p[2]].map(|c| ((u32::from(c) * a + 255 * (255 - a) + 127) / 255) as u8)
}

fn rgb_picture(pixels: Pixels) -> Picture<u8> {
    let bytes = &pixels.data;
    let data = match pixels.format {
        PixFmt::Rgb8 => bytes.as_chunks::<3>().0.to_vec(),
        PixFmt::Bgr8 => bytes
            .as_chunks::<3>()
            .0
            .par_iter()
            .map(|p| [p[2], p[1], p[0]])
            .collect(),
        PixFmt::Bgrx8 => bytes
            .as_chunks::<4>()
            .0
            .par_iter()
            .map(|p| [p[2], p[1], p[0]])
            .collect(),
        PixFmt::Rgba8 => bytes
            .as_chunks::<4>()
            .0
            .par_iter()
            .map(over_white)
            .collect(),
    };
    Picture {
        width: pixels.width,
        height: pixels.height,
        data,
    }
}

fn to_srgb(picture: &mut Picture<u8>, profile: &[u8]) -> Option<()> {
    let profile = ColorProfile::new_from_slice(profile).ok()?;
    if profile.color_space != DataColorSpace::Rgb {
        return None;
    }
    let transform = profile
        .create_transform_8bit(
            Layout::Rgb,
            &ColorProfile::new_srgb(),
            Layout::Rgb,
            TransformOptions::default(),
        )
        .ok()?;
    let row = picture.width as usize;
    picture
        .data
        .par_chunks_mut(row * 64)
        .try_for_each(|rows| {
            let from = rows.to_vec();
            transform.transform(from.as_flattened(), rows.as_flattened_mut())
        })
        .ok()
}

fn load_picture(path: &Path, long_edge: Option<u32>) -> Result<Loaded, String> {
    let decoded = decode::image_pixels(path, long_edge.unwrap_or(u32::MAX))?;
    let mut picture = rgb_picture(decoded.pixels);
    if let Some(profile) = decoded.profile {
        to_srgb(&mut picture, &profile);
    }
    Ok(Loaded {
        full: full_size(path).unwrap_or((picture.width, picture.height)),
        source: Source::Srgb8(picture),
    })
}

pub fn rgb_pixels(picture: Picture<u8>) -> Pixels {
    Pixels {
        width: picture.width,
        height: picture.height,
        format: PixFmt::Rgb8,
        data: picture.data.into_flattened(),
    }
}

fn delta_planes(picture: &Picture<u16>) -> Vec<u8> {
    let count = picture.data.len();
    let mut out = vec![0u8; count * 6];
    for (channel, planes) in out.chunks_exact_mut(count * 2).enumerate() {
        let (high, low) = planes.split_at_mut(count);
        for (row, pixels) in picture
            .data
            .chunks_exact(picture.width as usize)
            .enumerate()
        {
            let mut before = 0u16;
            for (x, pixel) in pixels.iter().enumerate() {
                let value = pixel[channel] & 0xFFF0;
                let [h, l] = value.wrapping_sub(before).to_be_bytes();
                let at = row * picture.width as usize + x;
                (high[at], low[at]) = (h, l);
                before = value;
            }
        }
    }
    out
}

fn deflate(data: &[u8]) -> Result<Vec<u8>, String> {
    use std::io::Write;
    let mut out = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::none());
    out.write_all(data).map_err(|e| e.to_string())?;
    out.finish().map_err(|e| e.to_string())
}

pub fn source_file(path: &Path) -> Result<Vec<u8>, String> {
    let edge = if is_raw(path) {
        LINEAR16_FILE_EDGE
    } else {
        SRGB8_FILE_EDGE
    };
    let Loaded { source, full } = load(path, Some(edge))?;
    let (width, height) = source.size();
    let (kind, code, max, payload) = match source {
        Source::Srgb8(picture) => {
            let jpeg = rgb_pixels(picture).encode_jpeg_full_chroma(FILE_JPEG_QUALITY)?;
            ("srgb8", 0, 1.0, jpeg.bytes)
        }
        Source::Linear16 { picture, max } => {
            ("linear16", 1, max, deflate(&delta_planes(&picture))?)
        }
    };
    let header = json!({
        "kind": kind,
        "width": width,
        "height": height,
        "full_width": full.0,
        "full_height": full.1,
        "max": max,
    })
    .to_string();
    let mut out = Vec::with_capacity(12 + header.len() + payload.len());
    out.extend_from_slice(b"LPES");
    out.extend_from_slice(&[FILE_VERSION, code, 0, 0]);
    out.extend_from_slice(&(header.len() as u32).to_le_bytes());
    out.extend_from_slice(header.as_bytes());
    out.extend_from_slice(&payload);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    fn scratch(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("lpview-source-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir.join(name)
    }

    #[test]
    fn turns_samples_like_the_viewer_turns_pixels() {
        let picture = Picture {
            width: 3,
            height: 2,
            data: (0..6u8).map(|v| [v, v, v]).collect(),
        };
        for orientation in 1..=8 {
            let expected = orient::apply(rgb_pixels(picture.clone()), orientation);
            let turned = rgb_pixels(upright(picture.clone(), orientation));
            assert_eq!(turned.data, expected.data, "orientation {orientation}");
            assert_eq!(turned.width, expected.width, "orientation {orientation}");
        }
    }

    #[test]
    fn see_through_pixels_lie_over_white() {
        assert_eq!(over_white(&[10, 20, 30, 255]), [10, 20, 30]);
        assert_eq!(over_white(&[10, 20, 30, 0]), [255, 255, 255]);
        assert_eq!(over_white(&[0, 0, 0, 128]), [127, 127, 127]);
    }

    #[test]
    fn a_display_p3_picture_becomes_srgb() {
        let mut picture = Picture {
            width: 2,
            height: 1,
            data: vec![[200, 100, 50], [128, 128, 128]],
        };
        let p3 = ColorProfile::new_display_p3().encode().unwrap();
        to_srgb(&mut picture, &p3).unwrap();
        let [red, grey] = [picture.data[0], picture.data[1]];
        assert!(red[0] > 210 && red[1] < 100, "{red:?}");
        assert!(grey.iter().all(|c| c.abs_diff(128) <= 1), "{grey:?}");
        let before = picture.clone();
        assert!(to_srgb(&mut picture, b"no profile").is_none());
        assert_eq!(picture, before);
    }

    #[test]
    fn the_source_file_holds_a_header_and_a_jpeg() {
        let path = scratch("wide.png");
        image::RgbImage::from_pixel(2600, 13, image::Rgb([200, 100, 50]))
            .save(&path)
            .unwrap();
        let file = source_file(&path).unwrap();
        assert_eq!(&file[..8], b"LPES\x01\x00\x00\x00");
        let length = u32::from_le_bytes(file[8..12].try_into().unwrap()) as usize;
        let header: serde_json::Value = serde_json::from_slice(&file[12..12 + length]).unwrap();
        assert_eq!(header["kind"], "srgb8");
        assert_eq!(
            (&header["width"], &header["height"]),
            (&json!(2560), &json!(13))
        );
        assert_eq!(header["full_width"], 2600);
        let jpeg = image::load_from_memory(&file[12 + length..]).unwrap();
        assert_eq!((jpeg.width(), jpeg.height()), (2560, 13));
        assert!(load(&scratch("missing.jpg"), None).is_err());
        assert!(load(&scratch("film.mp4"), None).is_err());
    }

    #[test]
    fn linear_planes_hold_row_differences() {
        let picture = Picture {
            width: 2,
            height: 1,
            data: vec![[0x1234, 0, 0xFFFF], [0x1244, 0x10, 0]],
        };
        let mut planes = Vec::new();
        let packed = deflate(&delta_planes(&picture)).unwrap();
        flate2::read::ZlibDecoder::new(packed.as_slice())
            .read_to_end(&mut planes)
            .unwrap();
        assert_eq!(
            planes,
            [
                0x12, 0x00, 0x30, 0x10, 0, 0, 0, 0x10, 0xFF, 0x00, 0xF0, 0x10
            ]
        );
    }
}
