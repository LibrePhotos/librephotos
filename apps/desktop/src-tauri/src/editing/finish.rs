use super::develop::Rgb;
use super::mathf::{luma, pow, smoothstep};
use super::recipe::{Grain, Vignette};

#[derive(Debug, Clone, Copy)]
pub struct VignetteStage {
    scale: (f32, f32),
    power: f32,
    inner: f32,
    outer: f32,
    amount: f32,
}

impl VignetteStage {
    pub fn new(settings: &Vignette, (width, height): (u32, u32)) -> Option<VignetteStage> {
        if settings.amount == 0.0 {
            return None;
        }
        let aspect = f64::from(width) / f64::from(height);
        let r = settings.roundness / 100.0;
        let scale = if r > 0.0 && aspect > 1.0 {
            (1.0 + (aspect - 1.0) * r, 1.0)
        } else if r > 0.0 && aspect < 1.0 {
            (1.0, 1.0 + (1.0 / aspect - 1.0) * r)
        } else {
            (1.0, 1.0)
        };
        let inner = 0.2 + settings.midpoint / 100.0;
        Some(VignetteStage {
            scale: (scale.0 as f32, scale.1 as f32),
            power: (2.0 - 6.0 * r.min(0.0)) as f32,
            inner: inner as f32,
            outer: (inner + 0.2 + settings.feather / 100.0) as f32,
            amount: (settings.amount / 100.0) as f32,
        })
    }

    #[inline(always)]
    pub fn pixel(&self, e: Rgb, u: f32, v: f32) -> Rgb {
        let qx = (2.0 * u - 1.0) * self.scale.0;
        let qy = (2.0 * v - 1.0) * self.scale.1;
        let n = self.power;
        let d = if n == 2.0 {
            (qx * qx + qy * qy).sqrt()
        } else {
            pow(pow(qx.abs(), n) + pow(qy.abs(), n), 1.0 / n)
        };
        let edge = 0.85 * self.amount * smoothstep(self.inner, self.outer, d);
        if self.amount < 0.0 {
            e.map(|c| c * (1.0 + edge))
        } else {
            e.map(|c| c + (1.0 - c) * edge)
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct GrainStage {
    across: f64,
    down: f64,
    rough: f64,
    seed: u32,
    amount: f32,
}

#[inline(always)]
fn hash(ix: u32, iy: u32, seed: u32) -> f64 {
    let mut n = ix.wrapping_mul(0x8DA6_B343)
        ^ iy.wrapping_mul(0xD816_3841)
        ^ seed.wrapping_mul(0xCB1A_B31F);
    n ^= n >> 15;
    n = n.wrapping_mul(0x2C1B_3C6D);
    n ^= n >> 12;
    n = n.wrapping_mul(0x297A_2D39);
    n ^= n >> 15;
    f64::from(n) / 4_294_967_295.0 * 2.0 - 1.0
}

#[inline(always)]
fn noise(gx: f64, gy: f64, seed: u32) -> f64 {
    let (x, y) = (gx.floor(), gy.floor());
    let (fx, fy) = (gx - x, gy - y);
    let (ix, iy) = (x as i64 as u32, y as i64 as u32);
    let (ix1, iy1) = (ix.wrapping_add(1), iy.wrapping_add(1));
    let left = hash(ix, iy, seed) * (1.0 - fy) + hash(ix, iy1, seed) * fy;
    let right = hash(ix1, iy, seed) * (1.0 - fy) + hash(ix1, iy1, seed) * fy;
    left * (1.0 - fx) + right * fx
}

impl GrainStage {
    pub fn new(settings: &Grain, (width, height): (u32, u32)) -> Option<GrainStage> {
        if settings.amount == 0.0 {
            return None;
        }
        let long_edge = f64::from(width.max(height));
        let cells = 2560.0 / (1.0 + 3.0 * settings.size / 100.0);
        Some(GrainStage {
            across: cells * f64::from(width) / long_edge,
            down: cells * f64::from(height) / long_edge,
            rough: settings.roughness / 100.0,
            seed: settings.seed,
            amount: (0.18 * (settings.amount / 100.0)) as f32,
        })
    }

    #[inline(always)]
    pub fn pixel(&self, e: Rgb, u: f64, v: f64) -> Rgb {
        let (gx, gy) = (u * self.across, v * self.down);
        let fine = noise(gx, gy, self.seed);
        let coarse = noise(2.0 * gx + 17.0, 2.0 * gy + 31.0, self.seed);
        let n = (1.0 - 0.5 * self.rough) * fine + 0.5 * self.rough * coarse;
        let y = luma(e);
        let amount = self.amount * n as f32 * (4.0 * y * (1.0 - y)).clamp(0.0, 1.0).sqrt();
        e.map(|c| (c + amount).clamp(0.0, 1.0))
    }
}
