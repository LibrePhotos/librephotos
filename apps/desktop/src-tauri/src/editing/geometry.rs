use super::mathf::round_half_up;
use super::recipe::{Crop, FULL_CROP, Geometry};

pub type Affine = [f64; 6];

pub fn oriented_size(width: u32, height: u32, orientation: u32) -> (u32, u32) {
    if (orientation / 90) % 2 == 1 {
        (height, width)
    } else {
        (width, height)
    }
}

fn default_crop_scale(width: f64, height: f64, straighten: f64) -> f64 {
    let angle = straighten.to_radians();
    let (cos, sin) = (angle.cos().abs(), angle.sin().abs());
    (width / (width * cos + height * sin)).min(height / (width * sin + height * cos))
}

fn effective_crop(geometry: &Geometry, width: u32, height: u32) -> Crop {
    if let Some(crop) = geometry.crop {
        return crop;
    }
    if geometry.straighten == 0.0 {
        return FULL_CROP;
    }
    let s = default_crop_scale(f64::from(width), f64::from(height), geometry.straighten);
    Crop {
        w: s,
        h: s,
        ..FULL_CROP
    }
}

pub fn output_size(geometry: &Geometry, source: (u32, u32), long_edge: Option<u32>) -> (u32, u32) {
    let (width, height) = oriented_size(source.0, source.1, geometry.orientation);
    let crop = effective_crop(geometry, width, height);
    let out_w = round_half_up(crop.w * f64::from(width)).max(1);
    let out_h = round_half_up(crop.h * f64::from(height)).max(1);
    let long = out_w.max(out_h);
    match long_edge {
        Some(edge) if long > edge => {
            let factor = f64::from(edge) / f64::from(long);
            (
                round_half_up(f64::from(out_w) * factor).max(1),
                round_half_up(f64::from(out_h) * factor).max(1),
            )
        }
        _ => (out_w, out_h),
    }
}

fn compose(outer: Affine, inner: Affine) -> Affine {
    let [a, b, c, d, e, f] = outer;
    let [p, q, r, s, t, u] = inner;
    [
        a * p + b * s,
        a * q + b * t,
        a * r + b * u + c,
        d * p + e * s,
        d * q + e * t,
        d * r + e * u + f,
    ]
}

#[derive(Debug, Clone, Copy)]
pub struct Frame {
    pub width: u32,
    pub height: u32,
    pub matrix: Affine,
}

pub fn make_frame(geometry: &Geometry, source: (u32, u32), long_edge: Option<u32>) -> Frame {
    let (w, h) = oriented_size(source.0, source.1, geometry.orientation);
    let crop = effective_crop(geometry, w, h);
    let (out_w, out_h) = output_size(geometry, source, long_edge);
    let (width, height) = (f64::from(w), f64::from(h));
    let angle = geometry.straighten.to_radians();
    let (cos, sin) = (angle.cos(), angle.sin());
    let to_offset = [
        crop.w * width / f64::from(out_w),
        0.0,
        -0.5 * crop.w * width,
        0.0,
        crop.h * height / f64::from(out_h),
        -0.5 * crop.h * height,
    ];
    let turn = [cos, sin, crop.cx * width, -sin, cos, crop.cy * height];
    let mut m = compose(turn, to_offset);
    if geometry.flip_h {
        m = compose([-1.0, 0.0, width, 0.0, 1.0, 0.0], m);
    }
    if geometry.flip_v {
        m = compose([1.0, 0.0, 0.0, 0.0, -1.0, height], m);
    }
    let (w0, h0) = (f64::from(source.0), f64::from(source.1));
    let unturn = match geometry.orientation {
        90 => [0.0, 1.0, 0.0, -1.0, 0.0, h0],
        180 => [-1.0, 0.0, w0, 0.0, -1.0, h0],
        270 => [0.0, -1.0, w0, 1.0, 0.0, 0.0],
        _ => [1.0, 0.0, 0.0, 0.0, 1.0, 0.0],
    };
    Frame {
        width: out_w,
        height: out_h,
        matrix: compose(unturn, m),
    }
}
