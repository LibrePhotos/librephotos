use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};

use rayon::prelude::*;

use super::develop::{Develop, PlaneValues, Rgb};
use super::finish::{GrainStage, VignetteStage};
use super::geometry::{Frame, make_frame};
use super::mathf::{log2, luma};
use super::recipe::Recipe;
use super::spatial::{
    Picture, Plane, Sample, Sharpen, Strip, area_resize, denoise, denoise_halo, plane_size, warp,
};

#[derive(Debug, Clone)]
pub enum Source {
    Srgb8(Picture<u8>),
    Linear16 { picture: Picture<u16>, max: f64 },
}

impl Source {
    pub fn size(&self) -> (u32, u32) {
        match self {
            Source::Srgb8(p) => (p.width, p.height),
            Source::Linear16 { picture: p, .. } => (p.width, p.height),
        }
    }

    fn max(&self) -> f64 {
        match self {
            Source::Srgb8(_) => 1.0,
            Source::Linear16 { max, .. } => *max,
        }
    }
}

#[derive(Debug, Default)]
pub struct Cancel(AtomicBool);

impl Cancel {
    pub fn cancel(&self) {
        self.0.store(true, Ordering::Relaxed);
    }

    pub fn requested(&self) -> bool {
        self.0.load(Ordering::Relaxed)
    }
}

#[derive(Debug, PartialEq, Eq)]
pub struct Cancelled;

fn pool() -> &'static rayon::ThreadPool {
    static POOL: OnceLock<rayon::ThreadPool> = OnceLock::new();
    POOL.get_or_init(|| {
        let cores = std::thread::available_parallelism().map_or(4, usize::from);
        rayon::ThreadPoolBuilder::new()
            .num_threads(cores.saturating_sub(2).clamp(1, 8))
            .thread_name(|i| format!("lpview-edit-{i}"))
            .build()
            .expect("start the edit render threads")
    })
}

fn srgb_table() -> Vec<f32> {
    (0..256)
        .map(|code| {
            let e = f64::from(code) / 255.0;
            if e <= 0.04045 {
                (e / 12.92) as f32
            } else {
                ((e + 0.055) / 1.055).powf(2.4) as f32
            }
        })
        .collect()
}

fn square_table(max: f64) -> Vec<f32> {
    (0..=65535u32)
        .map(|code| {
            let v = f64::from(code) / 65535.0;
            (max * v * v) as f32
        })
        .collect()
}

struct Job<'a> {
    width: usize,
    height: usize,
    u: f32,
    recipe: &'a Recipe,
    cancel: &'a Cancel,
}

impl Job<'_> {
    fn check(&self) -> Result<(), Cancelled> {
        if self.cancel.requested() {
            Err(Cancelled)
        } else {
            Ok(())
        }
    }

    fn strips<T: Send>(
        &self,
        out: &mut [T],
        halo: usize,
        work: impl Fn(Strip, &mut [T]) + Sync,
    ) -> Result<(), Cancelled> {
        let rows = Strip::rows_for(self.width, halo);
        out.par_chunks_mut(rows * self.width)
            .enumerate()
            .for_each(|(index, out)| {
                if !self.cancel.requested() {
                    work(Strip::at(index, rows, halo, self.height), out);
                }
            });
        self.check()
    }

    fn linear<T: Sample>(
        &self,
        encoded: &Picture<T>,
        convert: impl Fn(T) -> f32 + Sync,
    ) -> Result<Vec<Rgb>, Cancelled> {
        let mut d = vec![[0f32; 3]; self.width * self.height];
        let detail = &self.recipe.detail;
        let denoises = detail.nr_luminance > 0.0 || detail.nr_color > 0.0;
        let halo = if denoises { denoise_halo(self.u) } else { 0 };
        self.strips(&mut d, halo, |strip, out| {
            let rows = &encoded.data[strip.first * self.width..strip.last * self.width];
            if denoises {
                let linear: Vec<Rgb> = rows.iter().map(|p| p.map(&convert)).collect();
                out.copy_from_slice(&denoise(&linear, self.width, strip, self.u, detail));
            } else {
                for (o, p) in out.iter_mut().zip(rows) {
                    *o = p.map(&convert);
                }
            }
        })?;
        Ok(d)
    }

    fn develop(&self, d: &mut Picture<f32>, develop: &Develop) -> Result<(), Cancelled> {
        let planes = Planes::of(d, develop);
        self.check()?;
        let (width, height) = (self.width, self.height);
        self.strips(&mut d.data, 0, |strip, rows| {
            for (row, pixels) in rows.chunks_exact_mut(width).enumerate() {
                let y = strip.start + row;
                let [lc, lf, dk] = [&planes.lc, &planes.lf, &planes.dk]
                    .map(|plane| plane.as_ref().map(|p| p.row(y, height)));
                for (x, pixel) in pixels.iter_mut().enumerate() {
                    let at = |row: &Option<super::spatial::PlaneRow>| {
                        row.as_ref().map_or(0.0, |r| r.at(x))
                    };
                    let values = PlaneValues {
                        lc: at(&lc),
                        lf: at(&lf),
                        dk: at(&dk),
                    };
                    *pixel = develop.pixel(*pixel, values);
                }
            }
        })
    }

    fn finish(&self, e: &[Rgb]) -> Result<Vec<[u8; 3]>, Cancelled> {
        let size = (self.width as u32, self.height as u32);
        let sharpen = Sharpen::new(&self.recipe.detail, self.u);
        let vignette = VignetteStage::new(&self.recipe.vignette, size);
        let grain = GrainStage::new(&self.recipe.grain, size);
        let mut out = vec![[0u8; 3]; self.width * self.height];
        let halo = sharpen.as_ref().map_or(0, |s| s.halo);
        let columns: Vec<f64> = (0..self.width)
            .map(|x| (x as f64 + 0.5) / self.width as f64)
            .collect();
        self.strips(&mut out, halo, |strip, out| {
            let offsets = sharpen.as_ref().map(|s| s.offsets(e, self.width, strip));
            let own = &e[strip.start * self.width..strip.stop * self.width];
            for (i, (o, pixel)) in out.iter_mut().zip(own).enumerate() {
                let mut pixel = *pixel;
                if let Some(offsets) = &offsets {
                    pixel = pixel.map(|c| (c + offsets[i]).clamp(0.0, 1.0));
                }
                if vignette.is_some() || grain.is_some() {
                    let u = columns[i % self.width];
                    let v = ((strip.start + i / self.width) as f64 + 0.5) / self.height as f64;
                    if let Some(vignette) = &vignette {
                        pixel = vignette.pixel(pixel, u as f32, v as f32);
                    }
                    if let Some(grain) = &grain {
                        pixel = grain.pixel(pixel, u, v);
                    }
                }
                *o = pixel.map(|c| (c * 255.0 + 0.5) as u8);
            }
        })?;
        Ok(out)
    }
}

struct Planes {
    lc: Option<Plane>,
    lf: Option<Plane>,
    dk: Option<Plane>,
}

impl Planes {
    fn of(d: &Picture<f32>, develop: &Develop) -> Planes {
        let width = d.width as usize;
        let small = |cap: u32| -> Picture<f32> {
            let (w, h) = plane_size(d.width, d.height, cap);
            area_resize(d, w, h)
        };
        let plane = |picture: &Picture<f32>, sigma: f64, value: fn(&Rgb) -> f32| {
            let values: Vec<f32> = picture.data.iter().map(value).collect();
            let size = (picture.width, picture.height);
            let long = f64::from(picture.width.max(picture.height));
            Plane::new(&values, size, sigma * long, width)
        };
        let log_luma = |rgb: &Rgb| log2(luma(*rgb).max(1e-4));
        let darkest = |rgb: &Rgb| rgb[0].min(rgb[1]).min(rgb[2]).clamp(0.0, 1.0);
        let mut planes = Planes {
            lc: None,
            lf: None,
            dk: None,
        };
        if develop.needs_lc() || develop.needs_dk() {
            let picture = small(256);
            planes.lc = develop.needs_lc().then(|| plane(&picture, 0.02, log_luma));
            planes.dk = develop.needs_dk().then(|| plane(&picture, 0.02, darkest));
        }
        if develop.needs_lf() {
            planes.lf = Some(plane(&small(1024), 0.004, log_luma));
        }
        planes
    }
}

pub fn render(
    source: Source,
    recipe: &Recipe,
    long_edge: Option<u32>,
    cancel: &Cancel,
) -> Result<Picture<u8>, Cancelled> {
    pool().install(|| render_here(source, recipe, long_edge, cancel))
}

fn render_here(
    source: Source,
    recipe: &Recipe,
    long_edge: Option<u32>,
    cancel: &Cancel,
) -> Result<Picture<u8>, Cancelled> {
    let frame = make_frame(&recipe.geometry, source.size(), long_edge);
    let Frame { width, height, .. } = frame;
    let develop = Develop::new(recipe, source.max());
    let job = Job {
        width: width as usize,
        height: height as usize,
        u: width.max(height) as f32 / 2560.0,
        recipe,
        cancel,
    };
    let data = match source {
        Source::Srgb8(picture) => {
            let table = srgb_table();
            let warped = warp(picture, &frame);
            job.check()?;
            job.linear(&warped, |v| table[usize::from(v)])?
        }
        Source::Linear16 { picture, max } => {
            let table = square_table(max);
            let warped = warp(picture, &frame);
            job.check()?;
            job.linear(&warped, |v| table[usize::from(v)])?
        }
    };
    let mut d = Picture {
        width,
        height,
        data,
    };
    job.develop(&mut d, &develop)?;
    let data = job.finish(&d.data)?;
    Ok(Picture {
        width,
        height,
        data,
    })
}
