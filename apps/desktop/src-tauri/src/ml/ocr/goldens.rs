use std::io::Read;
use std::sync::OnceLock;

use base64::Engine;
use serde::Deserialize;
use serde::de::DeserializeOwned;

use super::boxes::{ProbMap, detector_size, text_area_fraction, text_boxes};
use super::image::{Bgr, Quad, cut_line, resize};
use super::lines::{self, Block, Charset};
use super::{Rules, TEXT_IN_PICTURES};
use crate::ml::manifest::Manifest;

#[derive(Deserialize)]
struct Map {
    width: usize,
    height: usize,
    values: String,
    to: [usize; 2],
    boxes: Vec<Quad>,
    area: f64,
}

#[derive(Deserialize)]
struct Picture {
    width: usize,
    height: usize,
    data: String,
}

#[derive(Deserialize)]
struct Crop {
    quad: Quad,
    #[serde(flatten)]
    expected: Picture,
}

#[derive(Deserialize)]
struct Size {
    from: [usize; 2],
    to: [usize; 2],
}

#[derive(Deserialize)]
struct Steps {
    steps: Vec<(usize, f32)>,
    text: String,
    confidence: f64,
}

#[derive(Deserialize)]
struct Order {
    blocks: Vec<[i32; 4]>,
    order: Vec<usize>,
}

fn golden<T: DeserializeOwned>(name: &str) -> T {
    static FIXTURE: OnceLock<serde_json::Value> = OnceLock::new();
    let all = FIXTURE.get_or_init(|| {
        serde_json::from_str(include_str!("../../../tests/ocr/fixture.json")).unwrap()
    });
    serde_json::from_value(all[name].clone()).unwrap()
}

fn unpacked(text: &str) -> Vec<u8> {
    let packed = base64::engine::general_purpose::STANDARD
        .decode(text)
        .unwrap();
    let mut out = Vec::new();
    flate2::read::ZlibDecoder::new(&packed[..])
        .read_to_end(&mut out)
        .unwrap();
    out
}

impl Picture {
    fn read(&self) -> Bgr {
        Bgr {
            width: self.width,
            height: self.height,
            data: unpacked(&self.data),
        }
    }
}

fn differences(got: &Bgr, want: &Bgr) -> (u8, f64) {
    assert_eq!((got.width, got.height), (want.width, want.height));
    let far: Vec<u8> = got
        .data
        .iter()
        .zip(&want.data)
        .map(|(a, b)| a.abs_diff(*b))
        .collect();
    let differ = far.iter().filter(|d| **d > 0).count();
    (
        far.iter().copied().max().unwrap_or(0),
        differ as f64 / far.len() as f64,
    )
}

#[test]
fn finds_the_boxes_the_server_finds() {
    let rules = Rules::of(Manifest::bundled().pack(TEXT_IN_PICTURES)).boxes;
    for m in golden::<Vec<Map>>("maps") {
        let values: Vec<f32> = unpacked(&m.values)
            .iter()
            .map(|v| f32::from(*v) / 255.0)
            .collect();
        let map = ProbMap {
            width: m.width,
            height: m.height,
            values: &values,
        };
        let boxes = text_boxes(&map, &rules, m.to[0], m.to[1]);
        assert_eq!(boxes.len(), m.boxes.len());
        for (got, want) in boxes.iter().flatten().zip(m.boxes.iter().flatten()) {
            let off = (got[0] - want[0]).abs().max((got[1] - want[1]).abs());
            assert!(off <= 1, "{}x{}: {got:?}, {want:?}", m.width, m.height);
        }
        assert!((text_area_fraction(&boxes, m.to[0], m.to[1]) - m.area).abs() < 1e-3);
    }
}

#[test]
fn scales_a_picture_like_the_server() {
    let source = golden::<Picture>("source").read();
    for want in golden::<Vec<Picture>>("resizes") {
        let got = resize(&source, want.width, want.height);
        assert_eq!(differences(&got, &want.read()), (0, 0.0));
    }
}

#[test]
fn cuts_a_line_out_like_the_server() {
    let page = golden::<Picture>("page").read();
    for want in golden::<Vec<Crop>>("crops") {
        let got = cut_line(&page, &want.quad);
        let (most, share) = differences(&got, &want.expected.read());
        assert!(
            most <= 1 && share < 0.01,
            "{:?}: {most}, {share}",
            want.quad
        );
    }
}

#[test]
fn sizes_the_detector_input_like_the_server() {
    for s in golden::<Vec<Size>>("sizes") {
        let (w, h) = detector_size(s.from[0], s.from[1], 1600);
        assert_eq!([w, h], s.to, "{:?}", s.from);
    }
}

#[test]
fn batches_the_lines_like_the_server() {
    let sizes: Vec<(usize, usize)> = golden("lines");
    let aspects: Vec<f64> = sizes.iter().map(|(w, h)| *w as f64 / *h as f64).collect();
    assert_eq!(
        lines::batches(&aspects),
        golden::<Vec<Vec<usize>>>("batches")
    );
    let widths: Vec<usize> = aspects.iter().map(|a| lines::line_width(*a)).collect();
    assert_eq!(widths, golden::<Vec<usize>>("widths"));
}

#[test]
fn decodes_the_characters_like_the_server() {
    let classes: usize = golden("classes");
    let charset = Charset::for_classes(classes).unwrap();
    assert_eq!(charset.classes(), classes);
    assert!(Charset::for_classes(classes + 1).is_err());
    for read in golden::<Vec<Steps>>("reads") {
        let mut values = vec![0f32; read.steps.len() * classes];
        for (i, (class, sure)) in read.steps.iter().enumerate() {
            values[i * classes + class] = *sure;
        }
        let (text, confidence) = charset.decode(&values);
        assert_eq!(text, read.text);
        assert!((confidence - read.confidence).abs() < 1e-6);
    }
}

#[test]
fn orders_the_lines_like_the_server() {
    for page in golden::<Vec<Order>>("pages") {
        let blocks = page
            .blocks
            .iter()
            .enumerate()
            .map(|(i, [x, y, w, h])| Block {
                text: i.to_string(),
                quad: [[*x, *y], [x + w, *y], [x + w, y + h], [*x, y + h]],
                confidence: 1.0,
            })
            .collect();
        let order: Vec<usize> = lines::reading_order(blocks)
            .iter()
            .map(|b| b.text.parse().unwrap())
            .collect();
        assert_eq!(order, page.order);
    }
}

#[test]
fn keeps_sure_lines_of_two_characters_and_more() {
    let quad = [[0, 0], [10, 0], [10, 10], [0, 10]];
    let read = vec![
        (quad, " Hi ".to_string(), 0.6),
        (quad, "x ".to_string(), 0.99),
        (quad, "unsure".to_string(), 0.59),
    ];
    let kept: Vec<String> = lines::blocks(read, 0.6)
        .into_iter()
        .map(|b| b.text)
        .collect();
    assert_eq!(kept, ["Hi"]);
}

#[test]
fn what_is_stored_is_placed_by_share_and_capped() {
    let block = Block {
        text: "ü".repeat(60),
        quad: [[0, 0], [100, 0], [100, 33], [0, 33]],
        confidence: 0.9,
    };
    let page = super::Page {
        width: 300,
        height: 100,
        blocks: vec![block; 600],
        text_area: 0.5,
    };
    let found = page.found();
    assert_eq!(found.text.chars().count(), super::MAX_TEXT_CHARS);
    assert_eq!(found.blocks.len(), super::MAX_BLOCKS);
    assert_eq!(found.blocks[0].quad[2], [0.33333, 0.33]);
}
