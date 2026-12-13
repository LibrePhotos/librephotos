use fast_image_resize as fr;
use serde::Deserialize;

use crate::pixels::{PixFmt, Pixels};

pub const EMBEDDING_DIM: usize = 512;

#[derive(Deserialize, Debug, Clone, PartialEq)]
#[serde(untagged)]
enum ImageSize {
    One(u32),
    Pair([u32; 2]),
}

#[derive(Deserialize, Debug, Clone)]
struct PreprocessFile {
    image_size: ImageSize,
    mean: [f32; 3],
    std: [f32; 3],
    #[serde(default = "bicubic")]
    interpolation: String,
    #[serde(default = "shortest")]
    resize_mode: String,
    logit_scale: f32,
    #[serde(default = "context")]
    context_length: usize,
}

fn bicubic() -> String {
    "bicubic".into()
}
fn shortest() -> String {
    "shortest".into()
}
fn context() -> usize {
    77
}

#[derive(Debug, Clone, PartialEq)]
pub struct Preprocess {
    pub size: u32,
    pub mean: [f32; 3],
    pub std: [f32; 3],
    pub filter: fr::FilterType,
    pub logit_scale: f32,
    pub context_length: usize,
}

impl Preprocess {
    pub fn parse(text: &str) -> Result<Preprocess, String> {
        let f: PreprocessFile = serde_json::from_str(text).map_err(|e| e.to_string())?;
        if f.resize_mode != "shortest" {
            return Err(format!("unsupported resize_mode {:?}", f.resize_mode));
        }
        let filter = match f.interpolation.as_str() {
            "bicubic" => fr::FilterType::CatmullRom,
            "bilinear" => fr::FilterType::Bilinear,
            other => return Err(format!("unsupported interpolation {other:?}")),
        };
        let size = match f.image_size {
            ImageSize::One(s) => s,
            ImageSize::Pair([w, h]) if w == h => w,
            ImageSize::Pair(p) => {
                return Err(format!("only square crops are supported, not {p:?}"));
            }
        };
        Ok(Preprocess {
            size,
            mean: f.mean,
            std: f.std,
            filter,
            logit_scale: f.logit_scale,
            context_length: f.context_length,
        })
    }
}

pub fn resized_size(width: u32, height: u32, size: u32) -> (u32, u32) {
    if width <= height {
        (size, (size as f64 * height as f64 / width as f64) as u32)
    } else {
        ((size as f64 * width as f64 / height as f64) as u32, size)
    }
}

pub fn crop_offsets(width: u32, height: u32, size: u32) -> (u32, u32) {
    let left = ((width as f64 - size as f64) / 2.0)
        .round_ties_even()
        .max(0.0) as u32;
    let top = ((height as f64 - size as f64) / 2.0)
        .round_ties_even()
        .max(0.0) as u32;
    (left, top)
}

fn rgb(p: Pixels) -> Vec<u8> {
    let bpp = p.format.bytes_per_pixel();
    let mut out = Vec::with_capacity(p.width as usize * p.height as usize * 3);
    for px in p.data.chunks_exact(bpp) {
        match p.format {
            PixFmt::Rgb8 | PixFmt::Rgba8 => out.extend_from_slice(&px[..3]),
            PixFmt::Bgr8 | PixFmt::Bgrx8 => out.extend_from_slice(&[px[2], px[1], px[0]]),
        }
    }
    out
}

pub fn prepare(p: Pixels, pre: &Preprocess) -> Result<Vec<f32>, String> {
    if p.width == 0 || p.height == 0 {
        return Err("empty image".into());
    }
    let (w, h) = (p.width, p.height);
    let size = pre.size;
    let (tw, th) = resized_size(w, h, size);
    let (tw, th) = (tw.max(size), th.max(size));
    let src = fr::images::Image::from_vec_u8(w, h, rgb(p), fr::PixelType::U8x3)
        .map_err(|e| e.to_string())?;
    let mut dst = fr::images::Image::new(tw, th, fr::PixelType::U8x3);
    let opts = fr::ResizeOptions::new().resize_alg(fr::ResizeAlg::Convolution(pre.filter));
    fr::Resizer::new()
        .resize(&src, &mut dst, &opts)
        .map_err(|e| e.to_string())?;
    let (left, top) = crop_offsets(tw, th, size);
    let data = dst.into_vec();
    let plane = (size * size) as usize;
    let mut out = vec![0f32; 3 * plane];
    for y in 0..size {
        let row = ((top + y) * tw + left) as usize * 3;
        for x in 0..size as usize {
            let i = row + x * 3;
            let at = (y * size) as usize + x;
            for c in 0..3 {
                out[c * plane + at] = (data[i + c] as f32 / 255.0 - pre.mean[c]) / pre.std[c];
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PREPROCESS: &str = r#"{"image_size": 224, "mean": [0.48145466, 0.4578275, 0.40821073],
        "std": [0.26862954, 0.26130258, 0.27577711], "interpolation": "bicubic", "resize_mode": "shortest",
        "context_length": 77, "logit_scale": 100.00000762939453}"#;

    #[test]
    fn the_long_edge_is_truncated_not_rounded() {
        assert_eq!(resized_size(333, 200, 224), (372, 224));
        assert_eq!(resized_size(200, 333, 224), (224, 372));
        assert_eq!(resized_size(224, 224, 224), (224, 224));
    }

    #[test]
    fn crop_offsets_are_rounded_like_python() {
        assert_eq!(crop_offsets(372, 224, 224), (74, 0));
        assert_eq!(crop_offsets(373, 224, 224), (74, 0));
        assert_eq!(crop_offsets(224, 375, 224), (0, 76));
    }

    #[test]
    fn reads_the_bundles_preprocessing() {
        let p = Preprocess::parse(PREPROCESS).unwrap();
        assert_eq!(p.size, 224);
        assert_eq!(p.context_length, 77);
        assert!((p.logit_scale - 100.0).abs() < 1e-4);
        let pair = PREPROCESS.replace("\"image_size\": 224", "\"image_size\": [224, 224]");
        assert_eq!(Preprocess::parse(&pair).unwrap().size, 224);
        for bad in [
            ("\"shortest\"", "\"longest\""),
            ("\"bicubic\"", "\"lanczos\""),
            ("\"image_size\": 224", "\"image_size\": [224, 200]"),
        ] {
            assert!(
                Preprocess::parse(&PREPROCESS.replace(bad.0, bad.1)).is_err(),
                "{bad:?}"
            );
        }
    }

    #[test]
    fn small_grey_and_bgr_images_become_normalised_crops() {
        let p = Preprocess::parse(PREPROCESS).unwrap();
        let grey = Pixels {
            width: 10,
            height: 6,
            format: PixFmt::Bgrx8,
            data: vec![128; 10 * 6 * 4],
        };
        let out = prepare(grey, &p).unwrap();
        assert_eq!(out.len(), 3 * 224 * 224);
        let expected = (128.0 / 255.0 - p.mean[0]) / p.std[0];
        assert!((out[0] - expected).abs() < 1e-5);
        let red = Pixels {
            width: 300,
            height: 300,
            format: PixFmt::Bgr8,
            data: [0u8, 0, 255].repeat(300 * 300),
        };
        let out = prepare(red, &p).unwrap();
        let plane = 224 * 224;
        assert!((out[0] - (1.0 - p.mean[0]) / p.std[0]).abs() < 1e-5);
        assert!((out[plane] - (0.0 - p.mean[1]) / p.std[1]).abs() < 1e-5);
    }
}
