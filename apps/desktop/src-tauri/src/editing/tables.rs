use super::recipe::{Curve, HueSatLum, Light, Point, Recipe};

pub const LUMA: [f64; 3] = [0.2126, 0.7152, 0.0722];
pub const SIZE: usize = 1024;
const BAND_HUES: [u32; 8] = [29, 55, 105, 142, 195, 262, 298, 330];

#[derive(Debug, Clone, Copy)]
pub struct WhiteBalance {
    pub k: [f64; 3],
    pub gain: f64,
    pub ceiling: f64,
}

pub fn white_balance(recipe: &Recipe, source_max: f64) -> WhiteBalance {
    let t = recipe.temp / 100.0;
    let g = recipe.tint / 100.0;
    let raw = [2f64.powf(0.6 * t), 2f64.powf(-0.4 * g), 2f64.powf(-0.6 * t)];
    let norm = raw[0] * LUMA[0] + raw[1] * LUMA[1] + raw[2] * LUMA[2];
    let k = raw.map(|v| v / norm);
    let gain = 2f64.powf(recipe.light.exposure);
    let brightest = k[0].max(k[1]).max(k[2]);
    WhiteBalance {
        k,
        gain,
        ceiling: (source_max * brightest * gain).max(1.0),
    }
}

fn positions() -> impl Iterator<Item = f64> {
    (0..SIZE).map(|i| i as f64 / (SIZE - 1) as f64)
}

pub fn light_table(light: &Light) -> Vec<f64> {
    let (b, w, c) = (
        light.blacks / 100.0,
        light.whites / 100.0,
        light.contrast / 100.0,
    );
    let q = 2f64.powf(0.75 * c);
    positions()
        .map(|x| {
            let x1 = (x + 0.15 * b * (1.0 - x).powi(3) + 0.15 * w * x.powi(3)).clamp(0.0, 1.0);
            if x1 < 0.5 {
                0.5 * (2.0 * x1).powf(q)
            } else {
                1.0 - 0.5 * (2.0 * (1.0 - x1)).powf(q)
            }
        })
        .collect()
}

struct Spline<'a> {
    points: &'a [Point],
    slopes: Vec<f64>,
}

impl Spline<'_> {
    fn new(points: &[Point]) -> Spline<'_> {
        let last = points.len() - 1;
        let h: Vec<f64> = points.windows(2).map(|p| p[1].0 - p[0].0).collect();
        let s: Vec<f64> = points
            .windows(2)
            .zip(&h)
            .map(|(p, h)| (p[1].1 - p[0].1) / h)
            .collect();
        let slopes = (0..=last)
            .map(|k| {
                if k == 0 {
                    s[0]
                } else if k == last {
                    s[last - 1]
                } else if s[k - 1] * s[k] <= 0.0 {
                    0.0
                } else {
                    let w1 = 2.0 * h[k] + h[k - 1];
                    let w2 = h[k] + 2.0 * h[k - 1];
                    (w1 + w2) / (w1 / s[k - 1] + w2 / s[k])
                }
            })
            .collect();
        Spline { points, slopes }
    }

    fn at(&self, x: f64) -> f64 {
        let last = self.points.len() - 1;
        if x < self.points[0].0 {
            return self.points[0].1;
        }
        if x > self.points[last].0 {
            return self.points[last].1;
        }
        let k = self
            .points
            .partition_point(|p| p.0 <= x)
            .saturating_sub(1)
            .min(last - 1);
        let ((x0, y0), (x1, y1)) = (self.points[k], self.points[k + 1]);
        let h = x1 - x0;
        let t = (x - x0) / h;
        let (t2, t3) = (t * t, t * t * t);
        (2.0 * t3 - 3.0 * t2 + 1.0) * y0
            + (t3 - 2.0 * t2 + t) * h * self.slopes[k]
            + (-2.0 * t3 + 3.0 * t2) * y1
            + (t3 - t2) * h * self.slopes[k + 1]
    }
}

pub fn curve_table(curve: &Curve) -> Vec<[f64; 3]> {
    let master = Spline::new(&curve.master);
    let channels = [&curve.red, &curve.green, &curve.blue].map(|points| Spline::new(points));
    positions()
        .map(|x| {
            let m = master.at(x);
            [0, 1, 2].map(|c| channels[c].at(m).clamp(0.0, 1.0))
        })
        .collect()
}

fn band_weights(degree: u32) -> [(usize, f64); 2] {
    for (index, start) in BAND_HUES.iter().enumerate() {
        let following = (index + 1) % BAND_HUES.len();
        let span = (BAND_HUES[following] + 360 - start) % 360;
        let offset = (degree + 360 - start) % 360;
        if offset < span {
            let t = f64::from(offset) / f64::from(span);
            return [(index, 1.0 - t), (following, t)];
        }
    }
    unreachable!("the bands cover the whole circle")
}

pub fn hue_table(mixer: &[HueSatLum; 8], bw_mix: &[f64; 8]) -> Vec<[f64; 4]> {
    (0..360)
        .map(|degree| {
            let mut row = [0.0; 4];
            for (band, weight) in band_weights(degree) {
                row[0] += weight * mixer[band].hue / 100.0 * 30.0;
                row[1] += weight * mixer[band].sat / 100.0;
                row[2] += weight * mixer[band].lum / 100.0;
                row[3] += weight * bw_mix[band] / 100.0;
            }
            row
        })
        .collect()
}

pub fn wheel_vector(hue: f64, sat: f64) -> (f64, f64) {
    let angle = hue.to_radians();
    (sat / 100.0 * angle.cos(), sat / 100.0 * angle.sin())
}
