use serde_json::{Map, Value};

pub const VERSION: f64 = 1.0;
pub const MAX_JSON_BYTES: usize = 16 * 1024;
const CURVE_POINTS: std::ops::RangeInclusive<usize> = 2..=16;
const ASPECTS: [&str; 14] = [
    "original", "1:1", "4:5", "5:4", "5:7", "7:5", "2:3", "3:2", "4:3", "3:4", "16:9", "9:16",
    "16:10", "10:16",
];
pub const BANDS: [&str; 8] = [
    "red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta",
];
pub const WHEELS: [&str; 4] = ["shadows", "midtones", "highlights", "global"];

pub type Point = (f64, f64);

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Crop {
    pub cx: f64,
    pub cy: f64,
    pub w: f64,
    pub h: f64,
}

pub const FULL_CROP: Crop = Crop {
    cx: 0.5,
    cy: 0.5,
    w: 1.0,
    h: 1.0,
};

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Geometry {
    pub orientation: u32,
    pub flip_h: bool,
    pub flip_v: bool,
    pub straighten: f64,
    pub crop: Option<Crop>,
}

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Light {
    pub exposure: f64,
    pub contrast: f64,
    pub highlights: f64,
    pub shadows: f64,
    pub whites: f64,
    pub blacks: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Curve {
    pub master: Vec<Point>,
    pub red: Vec<Point>,
    pub green: Vec<Point>,
    pub blue: Vec<Point>,
}

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Color {
    pub vibrance: f64,
    pub saturation: f64,
    pub bw: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct HueSatLum {
    pub hue: f64,
    pub sat: f64,
    pub lum: f64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Grading {
    pub wheels: [HueSatLum; 4],
    pub blending: f64,
    pub balance: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Effects {
    pub texture: f64,
    pub clarity: f64,
    pub dehaze: f64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Vignette {
    pub amount: f64,
    pub midpoint: f64,
    pub feather: f64,
    pub roundness: f64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Grain {
    pub amount: f64,
    pub size: f64,
    pub roughness: f64,
    pub seed: u32,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Detail {
    pub sharpen_amount: f64,
    pub sharpen_radius: f64,
    pub nr_luminance: f64,
    pub nr_color: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Recipe {
    pub geometry: Geometry,
    pub temp: f64,
    pub tint: f64,
    pub light: Light,
    pub curve: Curve,
    pub color: Color,
    pub mixer: [HueSatLum; 8],
    pub bw_mix: [f64; 8],
    pub grading: Grading,
    pub effects: Effects,
    pub vignette: Vignette,
    pub grain: Grain,
    pub detail: Detail,
}

struct Group {
    path: String,
    values: Map<String, Value>,
}

impl Group {
    fn of(path: &str, value: Option<Value>) -> Result<Group, String> {
        let values = match value {
            None => Map::new(),
            Some(Value::Object(values)) => values,
            Some(_) => return Err(format!("{path}: expected an object")),
        };
        Ok(Group {
            path: path.to_string(),
            values,
        })
    }

    fn child(&mut self, key: &str) -> Result<Group, String> {
        let value = self.values.remove(key);
        Group::of(&self.name(key), value)
    }

    fn name(&self, key: &str) -> String {
        format!("{}.{key}", self.path)
    }

    fn number(&mut self, key: &str, range: (f64, f64), default: f64) -> Result<f64, String> {
        match self.values.remove(key) {
            None => Ok(default),
            Some(value) => number_in(&value, range, &self.name(key)),
        }
    }

    fn signed(&mut self, key: &str) -> Result<f64, String> {
        self.number(key, (-100.0, 100.0), 0.0)
    }

    fn percent(&mut self, key: &str, default: f64) -> Result<f64, String> {
        self.number(key, (0.0, 100.0), default)
    }

    fn flag(&mut self, key: &str) -> Result<bool, String> {
        match self.values.remove(key) {
            None => Ok(false),
            Some(Value::Bool(flag)) => Ok(flag),
            Some(_) => Err(format!("{}: expected a boolean", self.name(key))),
        }
    }

    fn done(self) -> Result<(), String> {
        match self.values.keys().next() {
            None => Ok(()),
            Some(key) => Err(format!("{}: unknown key {key}", self.path)),
        }
    }
}

fn number_in(value: &Value, (low, high): (f64, f64), path: &str) -> Result<f64, String> {
    let number = value
        .as_f64()
        .filter(|n| n.is_finite())
        .ok_or_else(|| format!("{path}: expected a number"))?;
    if !(low..=high).contains(&number) {
        return Err(format!("{path}: {number} is outside {low} to {high}"));
    }
    Ok(number + 0.0)
}

fn choice<'a>(value: &Value, choices: &[&'a str], path: &str) -> Result<&'a str, String> {
    value
        .as_str()
        .and_then(|text| choices.iter().find(|c| **c == text).copied())
        .ok_or_else(|| format!("{path}: expected one of {}", choices.join(", ")))
}

fn geometry(mut group: Group) -> Result<Geometry, String> {
    let orientation = match group.values.remove("orientation") {
        None => 0,
        Some(value) => value
            .as_u64()
            .filter(|turn| matches!(turn, 0 | 90 | 180 | 270))
            .ok_or("geometry.orientation: expected one of 0, 90, 180, 270")?
            as u32,
    };
    let crop = match group.values.remove("crop") {
        None | Some(Value::Null) => None,
        Some(value) => Some(crop(value)?),
    };
    if let Some(value) = group.values.remove("aspect").filter(|v| !v.is_null()) {
        choice(&value, &ASPECTS, "geometry.aspect")?;
    }
    let parsed = Geometry {
        orientation,
        flip_h: group.flag("flip_h")?,
        flip_v: group.flag("flip_v")?,
        straighten: group.number("straighten", (-45.0, 45.0), 0.0)?,
        crop,
    };
    group.done()?;
    Ok(parsed)
}

fn crop(value: Value) -> Result<Crop, String> {
    let mut group = Group::of("geometry.crop", Some(value))?;
    let mut side = |key: &str| {
        if !group.values.contains_key(key) {
            return Err("geometry.crop: expected exactly cx, cy, w and h".to_string());
        }
        group.number(key, (0.0, 1.0), 0.0)
    };
    let crop = Crop {
        cx: side("cx")?,
        cy: side("cy")?,
        w: side("w")?,
        h: side("h")?,
    };
    group.done()?;
    if crop.w <= 0.0 || crop.h <= 0.0 {
        return Err("geometry.crop: w and h must be above 0".into());
    }
    Ok(crop)
}

fn curve_points(group: &mut Group, key: &str) -> Result<Vec<Point>, String> {
    let path = group.name(key);
    let Some(value) = group.values.remove(key) else {
        return Ok(vec![(0.0, 0.0), (1.0, 1.0)]);
    };
    let list = value
        .as_array()
        .filter(|list| CURVE_POINTS.contains(&list.len()))
        .ok_or_else(|| format!("{path}: expected 2 to 16 points"))?;
    let mut points: Vec<Point> = Vec::with_capacity(list.len());
    for point in list {
        let [x, y] = point.as_array().map_or(&[][..], Vec::as_slice) else {
            return Err(format!("{path}: expected [x, y]"));
        };
        let x = number_in(x, (0.0, 1.0), &path)?;
        let y = number_in(y, (0.0, 1.0), &path)?;
        if points.last().is_some_and(|last| x <= last.0) {
            return Err(format!("{path}: x must be strictly increasing"));
        }
        points.push((x, y));
    }
    Ok(points)
}

fn hue_sat_lum(mut group: Group, wheel: bool) -> Result<HueSatLum, String> {
    let parsed = if wheel {
        HueSatLum {
            hue: group.number("hue", (0.0, 360.0), 0.0)?,
            sat: group.percent("sat", 0.0)?,
            lum: group.signed("lum")?,
        }
    } else {
        HueSatLum {
            hue: group.signed("hue")?,
            sat: group.signed("sat")?,
            lum: group.signed("lum")?,
        }
    };
    group.done()?;
    Ok(parsed)
}

impl Recipe {
    pub fn parse(json: &str) -> Result<Recipe, String> {
        if json.len() > MAX_JSON_BYTES {
            return Err(format!("recipe: longer than {MAX_JSON_BYTES} bytes"));
        }
        let value: Value = serde_json::from_str(json).map_err(|e| format!("recipe: {e}"))?;
        Recipe::from_value(value)
    }

    pub fn from_value(value: Value) -> Result<Recipe, String> {
        let mut body = Group::of("recipe", Some(value))?;
        if let Some(version) = body.values.remove("version")
            && version.as_f64() != Some(VERSION)
        {
            return Err("version: expected 1".into());
        }
        let mut take = |key: &str| Group::of(key, body.values.remove(key));
        let geometry = geometry(take("geometry")?)?;

        let mut wb = take("wb")?;
        let (temp, tint) = (wb.signed("temp")?, wb.signed("tint")?);
        wb.done()?;

        let mut group = take("light")?;
        let light = Light {
            exposure: group.number("exposure", (-5.0, 5.0), 0.0)?,
            contrast: group.signed("contrast")?,
            highlights: group.signed("highlights")?,
            shadows: group.signed("shadows")?,
            whites: group.signed("whites")?,
            blacks: group.signed("blacks")?,
        };
        group.done()?;

        let mut group = take("curve")?;
        let curve = Curve {
            master: curve_points(&mut group, "master")?,
            red: curve_points(&mut group, "red")?,
            green: curve_points(&mut group, "green")?,
            blue: curve_points(&mut group, "blue")?,
        };
        group.done()?;

        let mut group = take("color")?;
        let color = Color {
            vibrance: group.signed("vibrance")?,
            saturation: group.signed("saturation")?,
            bw: match group.values.remove("treatment") {
                None => false,
                Some(value) => choice(&value, &["color", "bw"], "color.treatment")? == "bw",
            },
        };
        group.done()?;

        let mut group = take("mixer")?;
        let mut mixer = [HueSatLum::default(); 8];
        for (slot, band) in mixer.iter_mut().zip(BANDS) {
            *slot = hue_sat_lum(group.child(band)?, false)?;
        }
        group.done()?;

        let mut group = take("bw_mix")?;
        let mut bw_mix = [0.0; 8];
        for (slot, band) in bw_mix.iter_mut().zip(BANDS) {
            *slot = group.signed(band)?;
        }
        group.done()?;

        let mut group = take("grading")?;
        let mut wheels = [HueSatLum::default(); 4];
        for (slot, wheel) in wheels.iter_mut().zip(WHEELS) {
            *slot = hue_sat_lum(group.child(wheel)?, true)?;
        }
        let grading = Grading {
            wheels,
            blending: group.percent("blending", 50.0)?,
            balance: group.signed("balance")?,
        };
        group.done()?;

        let mut group = take("effects")?;
        let effects = Effects {
            texture: group.signed("texture")?,
            clarity: group.signed("clarity")?,
            dehaze: group.signed("dehaze")?,
        };
        group.done()?;

        let mut group = take("vignette")?;
        let vignette = Vignette {
            amount: group.signed("amount")?,
            midpoint: group.percent("midpoint", 50.0)?,
            feather: group.percent("feather", 50.0)?,
            roundness: group.signed("roundness")?,
        };
        group.done()?;

        let mut group = take("grain")?;
        let grain = Grain {
            amount: group.percent("amount", 0.0)?,
            size: group.percent("size", 25.0)?,
            roughness: group.percent("roughness", 50.0)?,
            seed: match group.values.remove("seed") {
                None => 0,
                Some(value) => value
                    .as_u64()
                    .and_then(|seed| u32::try_from(seed).ok())
                    .ok_or("grain.seed: expected an integer from 0 to 4294967295")?,
            },
        };
        group.done()?;

        let mut group = take("detail")?;
        let detail = Detail {
            sharpen_amount: group.number("sharpen_amount", (0.0, 150.0), 0.0)?,
            sharpen_radius: group.number("sharpen_radius", (0.5, 3.0), 1.0)?,
            nr_luminance: group.percent("nr_luminance", 0.0)?,
            nr_color: group.percent("nr_color", 0.0)?,
        };
        group.done()?;
        body.done()?;

        Ok(Recipe {
            geometry,
            temp,
            tint,
            light,
            curve,
            color,
            mixer,
            bw_mix,
            grading,
            effects,
            vignette,
            grain,
            detail,
        })
    }

    pub fn colour_active(&self) -> bool {
        self.color != Color::default()
            || self.mixer != [HueSatLum::default(); 8]
            || self.bw_mix != [0.0; 8]
            || self.grading
                != Grading {
                    wheels: [HueSatLum::default(); 4],
                    blending: 50.0,
                    balance: 0.0,
                }
    }
}

impl Light {
    pub fn table_active(&self) -> bool {
        self.contrast != 0.0 || self.whites != 0.0 || self.blacks != 0.0
    }
}

impl Curve {
    pub fn active(&self) -> bool {
        let identity = |points: &[Point]| {
            points[0].0 == 0.0
                && points[points.len() - 1].0 == 1.0
                && points.iter().all(|(x, y)| x == y)
        };
        ![&self.master, &self.red, &self.green, &self.blue]
            .iter()
            .all(|points| identity(points))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sparse_recipe_gets_its_defaults() {
        let recipe = Recipe::parse(r#"{"version":1,"light":{"exposure":-0.0}}"#).unwrap();
        assert_eq!(recipe, Recipe::parse("{}").unwrap());
        assert_eq!(
            format!("{recipe:?}"),
            format!("{:?}", Recipe::parse("{}").unwrap())
        );
        assert_eq!(recipe.grading.blending, 50.0);
        assert_eq!(recipe.detail.sharpen_radius, 1.0);
        assert!(!recipe.colour_active() && !recipe.curve.active());
    }

    #[test]
    fn untrusted_recipes_are_refused() {
        for (json, says) in [
            ("[]", "expected an object"),
            ("{", "recipe:"),
            (r#"{"version":2}"#, "version"),
            (r#"{"lights":{}}"#, "unknown key lights"),
            (r#"{"light":{"exposure":5.1}}"#, "outside"),
            (r#"{"light":{"exposure":"1"}}"#, "expected a number"),
            (r#"{"light":{"exposure":true}}"#, "expected a number"),
            (r#"{"light":{"glow":1}}"#, "unknown key glow"),
            (r#"{"light":3}"#, "expected an object"),
            (r#"{"geometry":{"orientation":45}}"#, "orientation"),
            (
                r#"{"geometry":{"crop":{"cx":0.5,"cy":0.5,"w":1}}}"#,
                "exactly",
            ),
            (
                r#"{"geometry":{"crop":{"cx":0.5,"cy":0.5,"w":0,"h":1}}}"#,
                "above 0",
            ),
            (r#"{"geometry":{"aspect":"9:17"}}"#, "aspect"),
            (r#"{"curve":{"master":[[0,0]]}}"#, "2 to 16"),
            (r#"{"curve":{"red":[[0.5,0],[0.5,1]]}}"#, "increasing"),
            (r#"{"curve":{"red":[[0,0],[1,2]]}}"#, "outside"),
            (r#"{"grain":{"seed":1.5}}"#, "seed"),
            (r#"{"grain":{"seed":4294967296}}"#, "seed"),
            (r#"{"mixer":{"red":{"hue":101}}}"#, "outside"),
            (r#"{"grading":{"global":{"sat":-1}}}"#, "outside"),
        ] {
            let error = Recipe::parse(json).unwrap_err();
            assert!(error.contains(says), "{json}: {error}");
        }
        let long = format!(r#"{{"version":1{}}}"#, " ".repeat(MAX_JSON_BYTES));
        assert!(Recipe::parse(&long).unwrap_err().contains("longer"));
    }
}
