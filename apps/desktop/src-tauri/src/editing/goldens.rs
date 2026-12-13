use base64::Engine;
use serde_json::Value;

use super::develop::{Develop, PlaneValues};
use super::finish::{GrainStage, VignetteStage};
use super::recipe::Recipe;
use super::render::{Cancel, Source, render};
use super::spatial::Picture;

const FLOAT_TOLERANCE: f64 = 2e-4;
const LEVELS: i32 = 2;
const MEAN_LEVELS: f64 = 0.35;

const PIXELS: &str = include_str!("../../../../backend/api/editing/testdata/goldens.json");
const RENDERS: &str = include_str!("../../../../backend/api/editing/testdata/render_goldens.json");

fn items(value: &Value) -> &Vec<Value> {
    value.as_array().unwrap()
}

fn number(value: &Value) -> f64 {
    value.as_f64().unwrap()
}

fn rgb(value: &Value) -> [f32; 3] {
    [0, 1, 2].map(|c| number(&value[c]) as f32)
}

fn recipe(case: &Value) -> Recipe {
    Recipe::from_value(case["recipe"].clone()).unwrap()
}

fn assert_close(actual: [f32; 3], expected: &Value, what: &str) {
    for c in 0..3 {
        let off = (f64::from(actual[c]) - number(&expected[c])).abs();
        assert!(
            off <= FLOAT_TOLERANCE,
            "{what}: {actual:?} is {off} away from {expected}"
        );
    }
}

#[test]
fn every_pixel_golden_of_the_develop_stage_is_met() {
    let goldens: Value = serde_json::from_str(PIXELS).unwrap();
    for case in items(&goldens["cases"]) {
        let recipe = recipe(case);
        for run in items(&case["runs"]) {
            let max = &run["source_max"];
            let input = items(&goldens["pixel_inputs"])
                .iter()
                .find(|entry| entry["source_max"] == *max)
                .unwrap();
            let develop = Develop::new(&recipe, number(max));
            for (pixel, e) in items(&input["pixels"]).iter().zip(items(&run["e"])) {
                let planes = PlaneValues {
                    lc: number(&pixel["lc"]) as f32,
                    lf: number(&pixel["lf"]) as f32,
                    dk: number(&pixel["dk"]) as f32,
                };
                let what = format!("{} at {} of max {max}", case["name"], pixel["rgb"]);
                assert_close(develop.pixel(rgb(&pixel["rgb"]), planes), e, &what);
            }
        }
    }
}

#[test]
fn every_pixel_golden_of_the_finish_stage_is_met() {
    let goldens: Value = serde_json::from_str(PIXELS).unwrap();
    for case in items(&goldens["finish_cases"]) {
        let recipe = recipe(case);
        for run in items(&case["runs"]) {
            let size = (number(&run["width"]) as u32, number(&run["height"]) as u32);
            let vignette = VignetteStage::new(&recipe.vignette, size);
            let grain = GrainStage::new(&recipe.grain, size);
            for (point, e) in items(&goldens["finish_points"])
                .iter()
                .zip(items(&run["e"]))
            {
                let (u, v) = (number(&point["uv"][0]), number(&point["uv"][1]));
                let mut pixel = rgb(&point["e"]);
                if let Some(vignette) = &vignette {
                    pixel = vignette.pixel(pixel, u as f32, v as f32);
                }
                if let Some(grain) = &grain {
                    pixel = grain.pixel(pixel, u, v);
                }
                assert_close(pixel, e, &format!("{} at {u}, {v}", case["name"]));
            }
        }
    }
}

fn scene(scene: &Value) -> Source {
    let width = number(&scene["width"]) as u32;
    let height = number(&scene["height"]) as u32;
    let mut codes = Vec::new();
    for y in 0..i64::from(height) {
        for x in 0..i64::from(width) {
            codes.push([0, 1, 2].map(|c: i64| {
                let mixed = (x * 73_856_093) ^ (y * 19_349_663) ^ (c * 83_492_791);
                let noise = (mixed >> 8).rem_euclid(13) - 6;
                let ramp = match c {
                    0 => 20 + x * 220 / i64::from(width),
                    1 => 30 + y * 200 / i64::from(height),
                    _ => 40 + (x / 9 + y / 7) % 2 * 120,
                };
                (ramp + noise).clamp(0, 255) as u16
            }));
        }
    }
    if scene["kind"] == "srgb8" {
        let data = codes.iter().map(|p| p.map(|v| v as u8)).collect();
        return Source::Srgb8(Picture {
            width,
            height,
            data,
        });
    }
    Source::Linear16 {
        picture: Picture {
            width,
            height,
            data: codes.iter().map(|p| p.map(|v| v * 257)).collect(),
        },
        max: number(&scene["max"]),
    }
}

#[test]
fn whole_renders_match_the_servers() {
    let goldens: Value = serde_json::from_str(RENDERS).unwrap();
    let mut failed = Vec::new();
    for case in items(&goldens["cases"]) {
        let name = case["name"].as_str().unwrap();
        let source = scene(&goldens["scenes"][case["scene"].as_str().unwrap()]);
        let long_edge = case["long_edge"].as_u64().map(|edge| edge as u32);
        let out = render(source, &recipe(case), long_edge, &Cancel::default()).unwrap();
        let size = (
            number(&case["width"]) as u32,
            number(&case["height"]) as u32,
        );
        assert_eq!((out.width, out.height), size, "{name}");
        let expected = base64::engine::general_purpose::STANDARD
            .decode(case["pixels"].as_str().unwrap())
            .unwrap();
        let (across, down) = (
            number(&case["across"]) as usize,
            number(&case["down"]) as usize,
        );
        let actual: Vec<u8> = out
            .data
            .chunks_exact(size.0 as usize)
            .step_by(down)
            .flat_map(|row| row.iter().step_by(across).flatten().copied())
            .collect();
        assert_eq!(actual.len(), expected.len(), "{name}");
        let off: Vec<i32> = actual
            .iter()
            .zip(&expected)
            .map(|(a, b)| (i32::from(*a) - i32::from(*b)).abs())
            .collect();
        let worst = off.iter().copied().max().unwrap_or(0);
        let mean = f64::from(off.iter().sum::<i32>()) / off.len() as f64;
        println!("{name}: at most {worst} levels off, {mean:.4} on average");
        if worst > LEVELS || mean > MEAN_LEVELS {
            failed.push(format!("{name}: {worst} levels, {mean:.4} on average"));
        }
    }
    assert!(failed.is_empty(), "{failed:#?}");
}
