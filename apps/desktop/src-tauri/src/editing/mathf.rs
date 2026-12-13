pub const LN_2: f32 = std::f32::consts::LN_2;

const ROUND: f32 = 12_582_912.0;

#[inline(always)]
pub fn exp(x: f32) -> f32 {
    let x = x.clamp(-87.0, 88.0);
    let shifted = x * std::f32::consts::LOG2_E + ROUND;
    let n = shifted - ROUND;
    let r = x - n * 0.693_359_4 + n * 2.121_944_4e-4;
    let z = r * r;
    let p = 1.987_569_1e-4;
    let p = p * r + 1.398_199_9e-3;
    let p = p * r + 8.333_452e-3;
    let p = p * r + 4.166_579_6e-2;
    let p = p * r + 1.666_666_5e-1;
    let p = p * r + 0.5;
    let y = p * z + r + 1.0;
    y * f32::from_bits(shifted.to_bits().wrapping_add(127) << 23)
}

#[inline(always)]
pub fn ln(x: f32) -> f32 {
    let bits = x.to_bits();
    let e = ((bits >> 23) as i32) - 126;
    let m = f32::from_bits((bits & 0x007f_ffff) | 0x3f00_0000);
    let low = m < std::f32::consts::FRAC_1_SQRT_2;
    let e = if low { e - 1 } else { e } as f32;
    let m = if low { m + m - 1.0 } else { m - 1.0 };
    let z = m * m;
    let p = 7.037_683_6e-2;
    let p = p * m - 1.151_461e-1;
    let p = p * m + 1.167_699_9e-1;
    let p = p * m - 1.242_014_1e-1;
    let p = p * m + 1.424_932_3e-1;
    let p = p * m - 1.666_805_7e-1;
    let p = p * m + 2.000_071_5e-1;
    let p = p * m - 2.499_999_4e-1;
    let p = p * m + 3.333_333e-1;
    let y = p * m * z - 2.121_944_4e-4 * e - 0.5 * z;
    m + y + 0.693_359_4 * e
}

#[inline(always)]
pub fn exp2(x: f32) -> f32 {
    exp(x * LN_2)
}

#[inline(always)]
pub fn log2(x: f32) -> f32 {
    ln(x) * std::f32::consts::LOG2_E
}

#[inline(always)]
pub fn pow(x: f32, p: f32) -> f32 {
    exp(ln(x.max(1e-30)) * p)
}

#[inline(always)]
pub fn smoothstep(a: f32, b: f32, x: f32) -> f32 {
    let t = ((x - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[inline(always)]
pub fn luma(rgb: [f32; 3]) -> f32 {
    rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
}

#[inline(always)]
pub fn oetf(x: f32) -> f32 {
    if x <= 0.003_130_8 {
        12.92 * x
    } else {
        1.055 * pow(x, 1.0 / 2.4) - 0.055
    }
}

#[inline(always)]
pub fn eotf(e: f32) -> f32 {
    if e <= 0.04045 {
        e / 12.92
    } else {
        pow((e + 0.055) / 1.055, 2.4)
    }
}

pub fn round_half_up(value: f64) -> u32 {
    (value + 0.5).floor().max(0.0) as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exp_and_ln_are_within_three_ulp() {
        let close = |got: f32, want: f64| {
            let error = ((f64::from(got) - want) / want).abs();
            assert!(error < 3.6e-7, "{got} for {want}: {error}");
        };
        for i in -8000..8000 {
            let x = i as f32 * 0.01;
            close(exp(x), f64::from(x).exp());
            let y = exp(x);
            if (y - 1.0).abs() > 0.02 {
                close(ln(y), f64::from(y).ln());
            }
        }
    }
}
