use rayon::prelude::*;

use super::develop::Rgb;
use super::geometry::Frame;
use super::mathf::{exp, luma, round_half_up};
use super::recipe::Detail;

const PRESCALE_ABOVE: f64 = 1.5;
const TAPS: [i32; 5] = [-2, -1, 0, 1, 2];
const STRIP_PIXELS: usize = 1 << 16;

pub trait Sample: Copy + Send + Sync + PartialEq {
    fn float(self) -> f32;
    fn from_float(value: f32) -> Self;
}

impl Sample for u8 {
    fn float(self) -> f32 {
        f32::from(self)
    }
    fn from_float(value: f32) -> u8 {
        (value + 0.5) as u8
    }
}

impl Sample for u16 {
    fn float(self) -> f32 {
        f32::from(self)
    }
    fn from_float(value: f32) -> u16 {
        (value + 0.5) as u16
    }
}

impl Sample for f32 {
    fn float(self) -> f32 {
        self
    }
    fn from_float(value: f32) -> f32 {
        value
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Picture<T> {
    pub width: u32,
    pub height: u32,
    pub data: Vec<[T; 3]>,
}

fn area_weights(from: usize, to: usize) -> Vec<(usize, Vec<f32>)> {
    let scale = from as f64 / to as f64;
    (0..to)
        .map(|i| {
            let start = i as f64 * scale;
            let end = (start + scale).min(from as f64);
            let first = (start + 1e-9).floor() as usize;
            let last = ((end - 1e-9).ceil() as usize).clamp(first + 1, from);
            let size = end - start;
            let weights = (first..last)
                .map(|s| ((end.min(s as f64 + 1.0) - start.max(s as f64)) / size) as f32)
                .collect();
            (first, weights)
        })
        .collect()
}

pub fn area_resize<T: Sample, U: Sample>(src: &Picture<T>, width: u32, height: u32) -> Picture<U> {
    let (sw, w) = (src.width as usize, width as usize);
    let columns = area_weights(sw, w);
    let rows = area_weights(src.height as usize, height as usize);
    let mut data = vec![[U::from_float(0.0); 3]; w * height as usize];
    data.par_chunks_mut(w)
        .zip(&rows)
        .for_each(|(out, (first, weights))| {
            let mut sums = vec![[0f32; 3]; w];
            for (offset, weight) in weights.iter().enumerate() {
                let row = &src.data[(first + offset) * sw..][..sw];
                for (sum, (start, across)) in sums.iter_mut().zip(&columns) {
                    let mut pixel = [0f32; 3];
                    for (p, k) in row[*start..].iter().zip(across) {
                        for c in 0..3 {
                            pixel[c] += p[c].float() * k;
                        }
                    }
                    for c in 0..3 {
                        sum[c] += pixel[c] * weight;
                    }
                }
            }
            for (o, sum) in out.iter_mut().zip(sums) {
                *o = sum.map(U::from_float);
            }
        });
    Picture {
        width,
        height,
        data,
    }
}

pub fn warp<T: Sample>(source: Picture<T>, frame: &Frame) -> Picture<T> {
    let [mut a, mut b, mut c, mut d, mut e, mut f] = frame.matrix;
    let density = (a * e - b * d).abs().sqrt();
    let mut source = source;
    if density > PRESCALE_ABOVE {
        let (w, h) = (f64::from(source.width), f64::from(source.height));
        let width = round_half_up(w / density).max(1);
        let height = round_half_up(h / density).max(1);
        source = area_resize(&source, width, height);
        let (sx, sy) = (f64::from(width) / w, f64::from(height) / h);
        (a, b, c) = (a * sx, b * sx, c * sx);
        (d, e, f) = (d * sy, e * sy, f * sy);
    }
    c += a * 0.5 + b * 0.5 - 0.5;
    f += d * 0.5 + e * 0.5 - 0.5;
    let same = [a, b, c, d, e, f] == [1.0, 0.0, 0.0, 0.0, 1.0, 0.0];
    if same && (source.width, source.height) == (frame.width, frame.height) {
        return source;
    }
    let (sw, sh) = (source.width as usize, source.height as usize);
    let width = frame.width as usize;
    let mut data = vec![[T::from_float(0.0); 3]; width * frame.height as usize];
    data.par_chunks_mut(width).enumerate().for_each(|(y, out)| {
        let y = y as f64;
        for (x, pixel) in out.iter_mut().enumerate() {
            let x = x as f64;
            let sx = (a * x + b * y + c).clamp(0.0, (sw - 1) as f64);
            let sy = (d * x + e * y + f).clamp(0.0, (sh - 1) as f64);
            let (x0, y0) = (sx as usize, sy as usize);
            let (x1, y1) = ((x0 + 1).min(sw - 1), (y0 + 1).min(sh - 1));
            let (fx, fy) = ((sx - x0 as f64) as f32, (sy - y0 as f64) as f32);
            let (top, bottom) = (&source.data[y0 * sw..][..sw], &source.data[y1 * sw..][..sw]);
            *pixel = [0, 1, 2].map(|c| {
                let upper = top[x0][c].float() * (1.0 - fx) + top[x1][c].float() * fx;
                let lower = bottom[x0][c].float() * (1.0 - fx) + bottom[x1][c].float() * fx;
                T::from_float(upper * (1.0 - fy) + lower * fy)
            });
        }
    });
    Picture {
        width: frame.width,
        height: frame.height,
        data,
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Strip {
    pub first: usize,
    pub start: usize,
    pub stop: usize,
    pub last: usize,
    pub height: usize,
}

impl Strip {
    pub fn rows_for(width: usize, halo: usize) -> usize {
        (STRIP_PIXELS / width).max(4 * halo).max(8)
    }

    pub fn at(index: usize, rows: usize, halo: usize, height: usize) -> Strip {
        let start = index * rows;
        let stop = (start + rows).min(height);
        Strip {
            first: start.saturating_sub(halo),
            start,
            stop,
            last: (stop + halo).min(height),
            height,
        }
    }

    fn row(&self, y: usize, shift: i32) -> usize {
        let row = (y as i64 + i64::from(shift)).clamp(0, self.height as i64 - 1);
        row as usize - self.first
    }
}

fn shift_columns(plane: &[f32], width: usize, offset: f32) -> Vec<f32> {
    if offset == 0.0 {
        return plane.to_vec();
    }
    let whole = offset.floor();
    let (t, last) = (offset - whole, width as i64 - 1);
    let index = |x: i64| (x + whole as i64).clamp(0, last) as usize;
    let taps: Vec<(usize, usize)> = (0..width as i64)
        .map(|x| (index(x), index(x + 1)))
        .collect();
    let mut out = Vec::with_capacity(plane.len());
    for row in plane.chunks_exact(width) {
        out.extend(taps.iter().map(|&(l, r)| row[l] * (1.0 - t) + row[r] * t));
    }
    out
}

struct RowTap {
    low: usize,
    high: usize,
    t: f32,
}

impl RowTap {
    fn new(strip: &Strip, y: usize, offset: f32) -> RowTap {
        let whole = offset.floor();
        RowTap {
            low: strip.row(y, whole as i32),
            high: strip.row(y, whole as i32 + 1),
            t: offset - whole,
        }
    }

    fn rows<'a>(&self, plane: &'a [f32], width: usize) -> (&'a [f32], &'a [f32]) {
        (
            &plane[self.low * width..][..width],
            &plane[self.high * width..][..width],
        )
    }
}

struct Average<'a> {
    guide: &'a [f32],
    width: usize,
    strip: Strip,
    step: f32,
    spread: f32,
}

impl Average<'_> {
    fn of<const N: usize>(&self, values: [&[f32]; N]) -> [Vec<f32>; N] {
        let width = self.width;
        let rows = self.strip.stop - self.strip.start;
        let scale = -1.0 / (2.0 * self.spread * self.spread);
        let mut weights = vec![0f32; rows * width];
        let mut totals = [(); N].map(|()| vec![0f32; rows * width]);
        let mut kernel = vec![0f32; width];
        for i in TAPS {
            let across = i as f32 * self.step;
            let guide = shift_columns(self.guide, width, across);
            let shifted = values.map(|v| shift_columns(v, width, across));
            for j in TAPS {
                let distance = -((i * i + j * j) as f32) / 4.5;
                for row in 0..rows {
                    let y = self.strip.start + row;
                    let tap = RowTap::new(&self.strip, y, j as f32 * self.step);
                    let centre = &self.guide[(y - self.strip.first) * width..][..width];
                    let (low, high) = tap.rows(&guide, width);
                    let t = tap.t;
                    let sums = &mut weights[row * width..][..width];
                    for x in 0..width {
                        let d = low[x] * (1.0 - t) + high[x] * t - centre[x];
                        let w = exp(d * d * scale + distance);
                        kernel[x] = w;
                        sums[x] += w;
                    }
                    for (total, plane) in totals.iter_mut().zip(&shifted) {
                        let (low, high) = tap.rows(plane, width);
                        let total = &mut total[row * width..][..width];
                        for x in 0..width {
                            total[x] += (low[x] * (1.0 - t) + high[x] * t) * kernel[x];
                        }
                    }
                }
            }
        }
        for total in &mut totals {
            for (t, w) in total.iter_mut().zip(&weights) {
                *t /= w;
            }
        }
        totals
    }
}

pub fn denoise_halo(u: f32) -> usize {
    (4.0 * u).ceil() as usize + 2
}

pub fn denoise(linear: &[Rgb], width: usize, strip: Strip, u: f32, detail: &Detail) -> Vec<Rgb> {
    let n = linear.len();
    let mut guide = Vec::with_capacity(n);
    let mut chroma = [0, 1, 2].map(|_| Vec::with_capacity(n));
    for pixel in linear {
        let p = pixel.map(|v| v.max(0.0).sqrt());
        let y = luma(p);
        guide.push(y);
        for c in 0..3 {
            chroma[c].push(p[c] - y);
        }
    }
    let inner = (strip.start - strip.first) * width..(strip.stop - strip.first) * width;
    let luminance = (detail.nr_luminance / 100.0) as f32;
    let colour = (detail.nr_color / 100.0) as f32;
    let average = |step: f32, spread: f32| Average {
        guide: &guide,
        width,
        strip,
        step,
        spread,
    };
    let smooth_y = (luminance > 0.0).then(|| {
        let [y] = average(u, 0.004 + 0.06 * luminance).of([&guide]);
        y
    });
    let smooth_c =
        (colour > 0.0).then(|| average(2.0 * u, 0.08).of([&chroma[0], &chroma[1], &chroma[2]]));
    inner
        .enumerate()
        .map(|(o, i)| {
            let y = smooth_y.as_ref().map_or(guide[i], |s| s[o]);
            [0, 1, 2].map(|c| {
                let own = chroma[c][i];
                let mixed = smooth_c
                    .as_ref()
                    .map_or(own, |s| own + (s[c][o] - own) * colour);
                let v = (y + mixed).max(0.0);
                v * v
            })
        })
        .collect()
}

pub struct Sharpen {
    sigma: f32,
    amount: f32,
    weights: [f32; 5],
    pub halo: usize,
}

impl Sharpen {
    pub fn new(detail: &Detail, u: f32) -> Option<Sharpen> {
        if detail.sharpen_amount == 0.0 {
            return None;
        }
        let raw = TAPS.map(|i| (f64::from(-(i * i)) / 2.0).exp());
        let norm: f64 = raw.iter().sum();
        let radius = detail.sharpen_radius as f32;
        Some(Sharpen {
            sigma: 0.8 * radius * u,
            amount: (1.2 * (detail.sharpen_amount / 100.0)) as f32,
            weights: raw.map(|w| (w / norm) as f32),
            halo: (1.6 * radius * u).ceil() as usize + 2,
        })
    }

    pub fn offsets(&self, e: &[Rgb], width: usize, strip: Strip) -> Vec<f32> {
        let buffer = &e[strip.first * width..strip.last * width];
        let y: Vec<f32> = buffer.iter().map(|p| luma(*p)).collect();
        let mut across = vec![0f32; y.len()];
        for (i, w) in TAPS.iter().zip(self.weights) {
            let shifted = shift_columns(&y, width, *i as f32 * self.sigma);
            for (sum, v) in across.iter_mut().zip(&shifted) {
                *sum += w * v;
            }
        }
        let rows = strip.stop - strip.start;
        let mut blur = vec![0f32; rows * width];
        for (j, w) in TAPS.iter().zip(self.weights) {
            for (row, out) in blur.chunks_exact_mut(width).enumerate() {
                let tap = RowTap::new(&strip, strip.start + row, *j as f32 * self.sigma);
                let (low, high) = tap.rows(&across, width);
                for x in 0..width {
                    out[x] += w * (low[x] * (1.0 - tap.t) + high[x] * tap.t);
                }
            }
        }
        let own = &y[(strip.start - strip.first) * width..];
        for (b, y) in blur.iter_mut().zip(own) {
            *b = self.amount * (y - *b);
        }
        blur
    }
}

pub struct Plane {
    across: Vec<f32>,
    width: usize,
    rows: usize,
}

fn blurred(values: &[f32], width: usize, height: usize, sigma: f64) -> Vec<f32> {
    let radius = (3.0 * sigma).ceil() as i64;
    let raw: Vec<f64> = (-radius..=radius)
        .map(|i| (-((i * i) as f64) / (2.0 * sigma * sigma)).exp())
        .collect();
    let norm: f64 = raw.iter().sum();
    let kernel: Vec<f32> = raw.iter().map(|w| (w / norm) as f32).collect();
    let at = |i: i64, last: usize| i.clamp(0, last as i64 - 1) as usize;
    let mut across = vec![0f32; values.len()];
    across
        .par_chunks_mut(width)
        .zip(values.par_chunks(width))
        .for_each(|(out, row)| {
            for (x, o) in out.iter_mut().enumerate() {
                *o = (-radius..=radius)
                    .zip(&kernel)
                    .map(|(i, w)| row[at(x as i64 + i, width)] * w)
                    .sum();
            }
        });
    let mut out = vec![0f32; values.len()];
    out.par_chunks_mut(width).enumerate().for_each(|(y, out)| {
        for (i, w) in (-radius..=radius).zip(&kernel) {
            let row = &across[at(y as i64 + i, height) * width..][..width];
            for (o, v) in out.iter_mut().zip(row) {
                *o += v * w;
            }
        }
    });
    out
}

impl Plane {
    pub fn new(values: &[f32], (w, h): (u32, u32), sigma: f64, width: usize) -> Plane {
        let (pw, ph) = (w as usize, h as usize);
        let small = blurred(values, pw, ph, sigma);
        let taps: Vec<(usize, usize, f32)> = (0..width).map(|x| linear_tap(x, width, pw)).collect();
        let mut across = Vec::with_capacity(width * ph);
        for row in small.chunks_exact(pw) {
            across.extend(
                taps.iter()
                    .map(|&(l, r, t)| row[l] * (1.0 - t) + row[r] * t),
            );
        }
        Plane {
            across,
            width,
            rows: ph,
        }
    }

    pub fn row(&self, y: usize, height: usize) -> PlaneRow<'_> {
        let (top, bottom, t) = linear_tap(y, height, self.rows);
        PlaneRow {
            top: &self.across[top * self.width..][..self.width],
            bottom: &self.across[bottom * self.width..][..self.width],
            t,
        }
    }
}

fn linear_tap(i: usize, size: usize, plane: usize) -> (usize, usize, f32) {
    let at = (i as f64 + 0.5) * plane as f64 / size as f64 - 0.5;
    let floor = at.floor();
    let last = plane as f64 - 1.0;
    (
        floor.clamp(0.0, last) as usize,
        (floor + 1.0).clamp(0.0, last) as usize,
        (at - floor) as f32,
    )
}

pub struct PlaneRow<'a> {
    top: &'a [f32],
    bottom: &'a [f32],
    t: f32,
}

impl PlaneRow<'_> {
    #[inline(always)]
    pub fn at(&self, x: usize) -> f32 {
        self.top[x] * (1.0 - self.t) + self.bottom[x] * self.t
    }
}

pub fn plane_size(width: u32, height: u32, cap: u32) -> (u32, u32) {
    let long = cap.min(width.max(height));
    let short =
        |a: u32, b: u32| round_half_up(f64::from(long) * f64::from(a) / f64::from(b)).max(1);
    if width >= height {
        (long, short(height, width))
    } else {
        (short(width, height), long)
    }
}
