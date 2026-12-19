use serde::Serialize;

use super::image::{Bgr, Quad, line_aspect, resize};

pub const CHANNELS: usize = 3;
pub const LINE_HEIGHT: usize = 48;
const LEAST_WIDTH: usize = 320;
const WIDTH_STEP: usize = 32;
const MAX_LINE_WIDTH: usize = 3200;
const MAX_BATCH_WIDTH: usize = 2560;
const BATCH: usize = 8;
const BLANK: usize = 0;
const MIN_BLOCK_CHARS: usize = 2;
const CHARSET: &str = include_str!("../../../data/ocr/ppocrv6_small.txt");

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Block {
    pub text: String,
    #[serde(rename = "box")]
    pub quad: Quad,
    pub confidence: f64,
}

pub struct Charset(Vec<&'static str>);

impl Charset {
    pub fn for_classes(classes: usize) -> Result<Charset, String> {
        let mut list: Vec<&'static str> = CHARSET.lines().collect();
        match classes.checked_sub(list.len()) {
            Some(1) => {}
            Some(2) => list.push(" "),
            _ => {
                return Err(format!(
                    "the model knows {classes} characters, the list has {}",
                    list.len()
                ));
            }
        }
        Ok(Charset(list))
    }

    pub fn classes(&self) -> usize {
        self.0.len() + 1
    }

    pub fn decode(&self, steps: &[f32]) -> (String, f64) {
        let mut text = String::new();
        let (mut sum, mut kept) = (0.0f64, 0usize);
        let mut previous = BLANK;
        for step in steps.chunks_exact(self.classes()) {
            let (class, sure) = step
                .iter()
                .enumerate()
                .fold(
                    (BLANK, f32::MIN),
                    |best, (i, v)| {
                        if *v > best.1 { (i, *v) } else { best }
                    },
                );
            if class != BLANK && class != previous {
                text.push_str(self.0[class - 1]);
                sum += f64::from(sure);
                kept += 1;
            }
            previous = class;
        }
        let confidence = if kept == 0 { 0.0 } else { sum / kept as f64 };
        (text, confidence)
    }
}

pub fn line_width(widest: f64) -> usize {
    let steps = (LINE_HEIGHT as f64 * widest / WIDTH_STEP as f64).ceil() as usize;
    (steps * WIDTH_STEP).clamp(LEAST_WIDTH, MAX_LINE_WIDTH)
}

pub fn batches(aspects: &[f64]) -> Vec<Vec<usize>> {
    let mut order: Vec<usize> = (0..aspects.len()).collect();
    order.sort_by(|&a, &b| aspects[a].total_cmp(&aspects[b]));
    let mut out: Vec<Vec<usize>> = Vec::new();
    let mut batch: Vec<usize> = Vec::new();
    for i in order {
        let width = line_width(aspects[i]);
        let full = batch.len() == BATCH || (batch.len() + 1) * width > MAX_BATCH_WIDTH;
        if full && !batch.is_empty() {
            out.push(std::mem::take(&mut batch));
        }
        batch.push(i);
    }
    if !batch.is_empty() {
        out.push(batch);
    }
    out
}

pub fn quad_batches(boxes: &[Quad]) -> Vec<Vec<usize>> {
    batches(&boxes.iter().map(line_aspect).collect::<Vec<_>>())
}

pub fn batch_width(lines: &[Bgr]) -> usize {
    line_width(
        lines
            .iter()
            .map(|l| l.width as f64 / l.height.max(1) as f64)
            .fold(0.0, f64::max),
    )
}

pub fn lay_in(line: &Bgr, width: usize, out: &mut [f32]) {
    let wanted = (LINE_HEIGHT as f64 * (line.width as f64 / line.height.max(1) as f64)).ceil();
    let used = (wanted as usize).clamp(1, width);
    let small = resize(line, used, LINE_HEIGHT);
    out.fill(0.0);
    for (i, px) in small.data.as_chunks::<CHANNELS>().0.iter().enumerate() {
        let (x, y) = (i % used, i / used);
        for (c, value) in px.iter().enumerate() {
            out[(c * LINE_HEIGHT + y) * width + x] = (f32::from(*value) / 255.0 - 0.5) / 0.5;
        }
    }
}

pub fn blocks(read: Vec<(Quad, String, f64)>, least_sure: f64) -> Vec<Block> {
    read.into_iter()
        .filter_map(|(quad, text, confidence)| {
            let text = text.trim().to_string();
            (confidence >= least_sure && text.chars().count() >= MIN_BLOCK_CHARS).then_some(Block {
                text,
                quad,
                confidence,
            })
        })
        .collect()
}

fn median(mut values: Vec<f64>) -> f64 {
    values.sort_by(f64::total_cmp);
    let half = values.len() / 2;
    match values.len() {
        0 => 0.0,
        n if n % 2 == 1 => values[half],
        _ => (values[half - 1] + values[half]) / 2.0,
    }
}

struct Placed {
    block: Block,
    middle: f64,
    left: i32,
    height: f64,
}

struct Row {
    middle: f64,
    items: Vec<Placed>,
}

pub fn reading_order(blocks: Vec<Block>) -> Vec<Block> {
    let mut items: Vec<Placed> = blocks
        .into_iter()
        .map(|block| {
            let ys = block.quad.map(|p| p[1]);
            let (low, high) = (ys.iter().min(), ys.iter().max());
            Placed {
                middle: ys.iter().map(|y| f64::from(*y)).sum::<f64>() / 4.0,
                left: block.quad.map(|p| p[0]).into_iter().min().unwrap_or(0),
                height: f64::from(high.unwrap_or(&0) - low.unwrap_or(&0)),
                block,
            }
        })
        .collect();
    let tolerance = (median(items.iter().map(|i| i.height).collect()) * 0.5).max(1.0);
    items.sort_by(|a, b| a.middle.total_cmp(&b.middle));
    let mut rows: Vec<Row> = Vec::new();
    for item in items {
        match rows
            .iter_mut()
            .find(|row| (item.middle - row.middle).abs() <= tolerance)
        {
            Some(row) => {
                row.items.push(item);
                row.middle =
                    row.items.iter().map(|i| i.middle).sum::<f64>() / row.items.len() as f64;
            }
            None => rows.push(Row {
                middle: item.middle,
                items: vec![item],
            }),
        }
    }
    rows.sort_by(|a, b| a.middle.total_cmp(&b.middle));
    rows.into_iter()
        .flat_map(|mut row| {
            row.items.sort_by_key(|i| i.left);
            row.items
        })
        .map(|i| i.block)
        .collect()
}
