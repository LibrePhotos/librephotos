use super::mathf::{eotf, exp, exp2, log2, luma, oetf, pow, smoothstep};
use super::recipe::Recipe;
use super::tables::{self, SIZE};

pub type Rgb = [f32; 3];

const KNEE: f32 = 0.8;

type Mat3 = [Rgb; 3];

const LMS_FROM_LINEAR: Mat3 = [
    [0.412_221_46, 0.536_332_55, 0.051_445_995],
    [0.211_903_5, 0.680_699_5, 0.107_396_96],
    [0.088_302_46, 0.281_718_85, 0.629_978_7],
];
const LAB_FROM_LMS: Mat3 = [
    [0.210_454_26, 0.793_617_8, -0.004_072_047],
    [1.977_998_5, -2.428_592_2, 0.450_593_7],
    [0.025_904_037, 0.782_771_77, -0.808_675_77],
];
const LMS_FROM_LAB: Mat3 = [
    [1.0, 0.396_337_78, 0.215_803_76],
    [1.0, -0.105_561_346, -0.063_854_17],
    [1.0, -0.089_484_18, -1.291_485_5],
];
const LINEAR_FROM_LMS: Mat3 = [
    [4.076_741_7, -3.307_711_6, 0.230_969_94],
    [-1.268_438, 2.609_757_4, -0.341_319_4],
    [-0.004_196_086_3, -0.703_418_6, 1.707_614_7],
];

#[inline(always)]
fn apply(m: &Mat3, v: Rgb) -> Rgb {
    [
        m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
        m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
        m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
    ]
}

#[derive(Debug, Clone, Copy, Default)]
pub struct PlaneValues {
    pub lc: f32,
    pub lf: f32,
    pub dk: f32,
}

#[derive(Debug, Clone, Copy, PartialEq)]
struct Wheel {
    a: f32,
    b: f32,
    lum: f32,
}

#[derive(Debug, Clone)]
struct Colour {
    hue: Vec<[f32; 4]>,
    uses: [bool; 4],
    bw: bool,
    vibrance: f32,
    saturation: f32,
    balance: f32,
    blending: f32,
    wheels: Option<[Wheel; 4]>,
}

#[derive(Debug, Clone)]
pub struct Develop {
    pub wb: tables::WhiteBalance,
    k: Rgb,
    gain: f32,
    ceiling: f32,
    dehaze: f32,
    highlights: f32,
    shadows: f32,
    clarity: f32,
    texture: f32,
    light: Option<Vec<f32>>,
    colour: Option<Colour>,
    curve: Option<Vec<Rgb>>,
}

fn colour(recipe: &Recipe) -> Colour {
    let hue = tables::hue_table(&recipe.mixer, &recipe.bw_mix);
    let wheels = recipe.grading.wheels.map(|w| {
        let (a, b) = tables::wheel_vector(w.hue, w.sat);
        Wheel {
            a: a as f32,
            b: b as f32,
            lum: w.lum as f32,
        }
    });
    let neutral = Wheel {
        a: 0.0,
        b: 0.0,
        lum: 0.0,
    };
    Colour {
        uses: [0, 1, 2, 3].map(|column: usize| hue.iter().any(|row| row[column] != 0.0)),
        hue: hue.iter().map(|row| row.map(|v| v as f32)).collect(),
        bw: recipe.color.bw,
        vibrance: (recipe.color.vibrance / 100.0) as f32,
        saturation: (recipe.color.saturation / 100.0) as f32,
        balance: (recipe.grading.balance / 100.0) as f32,
        blending: (recipe.grading.blending / 100.0) as f32,
        wheels: wheels.iter().any(|w| *w != neutral).then_some(wheels),
    }
}

impl Develop {
    pub fn new(recipe: &Recipe, source_max: f64) -> Develop {
        let wb = tables::white_balance(recipe, source_max);
        let percent = |value: f64| (value / 100.0) as f32;
        Develop {
            wb,
            k: wb.k.map(|k| (k as f32) * wb.gain as f32),
            gain: wb.gain as f32,
            ceiling: wb.ceiling as f32,
            dehaze: percent(recipe.effects.dehaze),
            highlights: percent(recipe.light.highlights),
            shadows: percent(recipe.light.shadows),
            clarity: percent(recipe.effects.clarity),
            texture: percent(recipe.effects.texture),
            light: recipe.light.table_active().then(|| {
                tables::light_table(&recipe.light)
                    .iter()
                    .map(|v| *v as f32)
                    .collect()
            }),
            colour: recipe.colour_active().then(|| colour(recipe)),
            curve: recipe.curve.active().then(|| {
                tables::curve_table(&recipe.curve)
                    .iter()
                    .map(|row| row.map(|v| v as f32))
                    .collect()
            }),
        }
    }

    pub fn needs_lc(&self) -> bool {
        self.highlights != 0.0 || self.shadows != 0.0 || self.clarity != 0.0
    }

    pub fn needs_lf(&self) -> bool {
        self.texture != 0.0
    }

    pub fn needs_dk(&self) -> bool {
        self.dehaze != 0.0
    }

    #[inline(always)]
    pub fn pixel(&self, linear: Rgb, planes: PlaneValues) -> Rgb {
        let mut rgb = linear;
        if self.dehaze != 0.0 {
            rgb = dehaze(rgb, planes.dk, self.dehaze);
        }
        rgb = [0, 1, 2].map(|c| rgb[c] * self.k[c]);
        if self.highlights != 0.0 || self.shadows != 0.0 {
            rgb = self.highlights_and_shadows(rgb, planes.lc);
        }
        if self.clarity != 0.0 || self.texture != 0.0 {
            let ly = log2(luma(linear).max(1e-4));
            rgb = self.clarity_and_texture(rgb, ly, planes);
        }
        let mut e = roll_off(rgb, self.ceiling);
        if let Some(light) = &self.light {
            e = e.map(|v| lookup(v, |i| light[i]));
        }
        if let Some(colour) = &self.colour {
            e = colour.pixel(e);
        }
        if let Some(curve) = &self.curve {
            e = [0, 1, 2].map(|c| lookup(e[c], |i| curve[i][c]));
        }
        e
    }

    #[inline(always)]
    fn highlights_and_shadows(&self, rgb: Rgb, lc: f32) -> Rgb {
        let blurred = pow((exp2(lc) * self.gain).clamp(0.0, 1.0), 1.0 / 2.2);
        let own = display(rgb);
        let d = blurred.max(own - 0.05).min(own + 0.05);
        let ws = 1.0 - smoothstep(0.0, 0.5, d);
        let mut wh = smoothstep(0.5, 1.0, d);
        if self.highlights < 0.0 {
            let brightest = (rgb[0].max(rgb[1]).max(rgb[2]) / self.ceiling).min(1.0);
            wh *= 1.0 - pow(brightest, 8.0);
        }
        let gain = exp2(1.5 * self.shadows * ws + 0.9 * self.highlights * wh);
        rgb.map(|v| v * gain)
    }

    #[inline(always)]
    fn clarity_and_texture(&self, rgb: Rgb, ly: f32, planes: PlaneValues) -> Rgb {
        let soft = |x: f32| x / (1.0 + 1.5 * x.abs());
        let own = 2.0 * display(rgb) - 1.0;
        let m = 1.0 - own * own;
        let mut stops = 0.0;
        if self.clarity != 0.0 {
            stops += 0.9 * self.clarity * soft(ly - planes.lc) * m;
        }
        if self.texture != 0.0 {
            stops += 1.2 * self.texture * soft(ly - planes.lf) * (0.5 + 0.5 * m);
        }
        let gain = exp2(stops);
        rgb.map(|v| v * gain)
    }
}

#[inline(always)]
fn display(rgb: Rgb) -> f32 {
    pow(luma(rgb).clamp(0.0, 1.0), 1.0 / 2.2)
}

#[inline(always)]
fn dehaze(rgb: Rgb, dk: f32, a: f32) -> Rgb {
    if a > 0.0 {
        let t = (1.0 - 0.6 * a * dk).max(0.4);
        rgb.map(|v| {
            let x = v.min(1.0);
            (1.0 - (1.0 - x) / t).max(0.0) + (v - x)
        })
    } else {
        let t = 1.0 - 0.6 * a.abs() * (0.4 + 0.6 * dk);
        rgb.map(|v| {
            let x = v.min(1.0);
            x * t + (1.0 - t) + (v - x)
        })
    }
}

#[inline(always)]
fn roll_off(rgb: Rgb, ceiling: f32) -> Rgb {
    rgb.map(|v| {
        let mut c = v.clamp(0.0, ceiling);
        if ceiling > 1.0 && c > KNEE {
            let t = (c - KNEE) / (ceiling - KNEE);
            let p = (ceiling - KNEE) / (1.0 - KNEE);
            c = KNEE + (1.0 - KNEE) * (1.0 - pow((1.0 - t).max(0.0), p));
        }
        oetf(c.clamp(0.0, 1.0))
    })
}

#[inline(always)]
fn lookup(x: f32, table: impl Fn(usize) -> f32) -> f32 {
    let pos = x.clamp(0.0, 1.0) * (SIZE - 1) as f32;
    let index = (pos as usize).min(SIZE - 2);
    let low = table(index);
    low + (table(index + 1) - low) * (pos - index as f32)
}

impl Colour {
    #[inline(always)]
    fn read(&self, hue: f32, column: usize) -> f32 {
        let floor = hue.floor();
        let index = floor as usize % 360;
        let frac = hue - floor;
        self.hue[index][column] * (1.0 - frac) + self.hue[(index + 1) % 360][column] * frac
    }

    #[inline(always)]
    fn pixel(&self, e: Rgb) -> Rgb {
        let third = 1.0 / 3.0;
        let lms = apply(&LMS_FROM_LINEAR, e.map(eotf)).map(|v| pow(v, third));
        let [mut lk, a, b] = apply(&LAB_FROM_LMS, lms);
        let mut chroma = (a * a + b * b).sqrt();
        let safe = chroma.max(1e-12);
        let (mut cos_h, mut sin_h) = (a / safe, b / safe);
        let needs_hue = self.uses.iter().any(|used| *used) || self.vibrance != 0.0;
        let mut hue = if needs_hue {
            b.atan2(a).to_degrees().rem_euclid(360.0)
        } else {
            0.0
        };
        let by_chroma = smoothstep(0.0, 0.05, chroma);
        let by_chroma_light = smoothstep(0.0, 0.12, chroma);
        if self.bw {
            if self.uses[3] {
                lk *= 1.0 + 0.5 * self.read(hue, 3) * by_chroma_light;
            }
            chroma = 0.0;
        } else {
            let tap = hue;
            if self.uses[0] {
                let delta = self.read(tap, 0) * by_chroma;
                hue += delta;
                let (sin_d, cos_d) = delta.to_radians().sin_cos();
                (cos_h, sin_h) = (cos_h * cos_d - sin_h * sin_d, sin_h * cos_d + cos_h * sin_d);
            }
            if self.uses[1] {
                chroma *= 1.0 + self.read(tap, 1) * by_chroma;
            }
            if self.uses[2] {
                lk *= 1.0 + 0.35 * self.read(tap, 2) * by_chroma_light;
            }
            if self.vibrance != 0.0 {
                let distance = (hue - 55.0).rem_euclid(360.0);
                let distance = distance.min(360.0 - distance) / 25.0;
                let skin = exp(-distance * distance);
                chroma *= 1.0
                    + 0.7
                        * self.vibrance
                        * (1.0 - smoothstep(0.0, 0.25, chroma))
                        * (1.0 - 0.8 * skin);
            }
            chroma *= 1.0 + self.saturation;
        }
        let (mut a, mut b) = (chroma * cos_h, chroma * sin_h);
        if let Some(wheels) = &self.wheels {
            (lk, a, b) = self.grade(wheels, lk, a, b);
        }
        let lms = apply(&LMS_FROM_LAB, [lk, a, b]).map(|v| v * v * v);
        apply(&LINEAR_FROM_LMS, lms).map(|v| oetf(v.clamp(0.0, 1.0)))
    }

    #[inline(always)]
    fn grade(&self, wheels: &[Wheel; 4], lk: f32, a: f32, b: f32) -> (f32, f32, f32) {
        let p = 0.5 - 0.25 * self.balance;
        let dd = 0.05 + 0.25 * self.blending;
        let ws = 1.0 - smoothstep(p - 0.25 - dd, p - 0.25 + dd, lk);
        let wh = smoothstep(p + 0.25 - dd, p + 0.25 + dd, lk);
        let wm = (1.0 - ws - wh).max(0.0);
        let protect = (lk / 0.08).clamp(0.0, 1.0) * ((1.0 - lk) / 0.04).clamp(0.0, 1.0);
        let mix = |part: fn(&Wheel) -> f32| {
            ws * part(&wheels[0]) + wm * part(&wheels[1]) + wh * part(&wheels[2]) + part(&wheels[3])
        };
        (
            lk + 0.2 * protect * mix(|w| w.lum) / 100.0,
            a + 0.10 * protect * mix(|w| w.a),
            b + 0.10 * protect * mix(|w| w.b),
        )
    }
}
