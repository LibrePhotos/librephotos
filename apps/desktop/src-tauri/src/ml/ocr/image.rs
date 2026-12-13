use crate::pixels::{PixFmt, Pixels};

const COEF_BITS: i32 = 11;
const COEF_ONE: f32 = (1 << COEF_BITS) as f32;
const SUBPIXELS: i32 = 32;
const CUBIC_BITS: i32 = 15;
const CUBIC_ONE: i32 = 1 << CUBIC_BITS;
const CUBIC_A: f32 = -0.75;
const ROTATE_ASPECT: f64 = 1.5;

pub type Quad = [[i32; 2]; 4];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bgr {
    pub width: usize,
    pub height: usize,
    pub data: Vec<u8>,
}

impl Bgr {
    pub fn from_pixels(p: Pixels) -> Bgr {
        let (width, height) = (p.width as usize, p.height as usize);
        let data = match p.format {
            PixFmt::Bgr8 => p.data,
            PixFmt::Rgb8 => {
                let mut data = p.data;
                for px in data.as_chunks_mut::<3>().0 {
                    px.swap(0, 2);
                }
                data
            }
            PixFmt::Bgrx8 => narrow(p.data, [0, 1, 2]),
            PixFmt::Rgba8 => narrow(p.data, [2, 1, 0]),
        };
        Bgr {
            width,
            height,
            data,
        }
    }

    fn row(&self, y: usize) -> &[u8] {
        let stride = self.width * 3;
        &self.data[y * stride..(y + 1) * stride]
    }
}

fn narrow(mut data: Vec<u8>, order: [usize; 3]) -> Vec<u8> {
    let count = data.len() / 4;
    for i in 0..count {
        let px = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
        for (c, from) in order.iter().enumerate() {
            data[i * 3 + c] = px[*from];
        }
    }
    data.truncate(count * 3);
    data
}

struct Step {
    near: usize,
    far: usize,
    weights: [i32; 2],
}

fn steps(from: usize, to: usize) -> Vec<Step> {
    let scale = from as f64 / to as f64;
    (0..to)
        .map(|i| {
            let at = ((i as f64 + 0.5) * scale - 0.5) as f32;
            let whole = at.floor();
            let part = at - whole;
            let last = from as i64 - 1;
            let clamp = |v: i64| v.clamp(0, last) as usize;
            let near = whole as i64;
            Step {
                near: clamp(near),
                far: clamp(near + 1),
                weights: [
                    ((1.0 - part) * COEF_ONE).round_ties_even() as i32,
                    (part * COEF_ONE).round_ties_even() as i32,
                ],
            }
        })
        .collect()
}

fn stretch(row: &[u8], columns: &[Step], out: &mut [i32]) {
    for (px, c) in out.as_chunks_mut::<3>().0.iter_mut().zip(columns) {
        let near = &row[c.near * 3..c.near * 3 + 3];
        let far = &row[c.far * 3..c.far * 3 + 3];
        for (ch, value) in px.iter_mut().enumerate() {
            *value = i32::from(near[ch]) * c.weights[0] + i32::from(far[ch]) * c.weights[1];
        }
    }
}

pub fn resize(src: &Bgr, width: usize, height: usize) -> Bgr {
    if (width, height) == (src.width, src.height) {
        return src.clone();
    }
    let columns = steps(src.width, width);
    let mut data = vec![0u8; width * height * 3];
    let mut held = [usize::MAX; 2];
    let mut lines = [vec![0i32; width * 3], vec![0i32; width * 3]];
    for (out, r) in data.chunks_exact_mut(width * 3).zip(steps(src.height, height)) {
        if held[1] == r.near {
            held.swap(0, 1);
            lines.swap(0, 1);
        }
        for (slot, wanted) in [r.near, r.far].into_iter().enumerate() {
            if held[slot] != wanted {
                stretch(src.row(wanted), &columns, &mut lines[slot]);
                held[slot] = wanted;
            }
        }
        let [near, far] = &lines;
        for ((value, a), b) in out.iter_mut().zip(near).zip(far) {
            let mixed = ((r.weights[0] * (a >> 4)) >> 16) + ((r.weights[1] * (b >> 4)) >> 16);
            *value = ((mixed + 2) >> 2).clamp(0, 255) as u8;
        }
    }
    Bgr {
        width,
        height,
        data,
    }
}

fn cubic(x: f32) -> [f32; 4] {
    let a = CUBIC_A;
    let first = ((a * (x + 1.0) - 5.0 * a) * (x + 1.0) + 8.0 * a) * (x + 1.0) - 4.0 * a;
    let second = ((a + 2.0) * x - (a + 3.0)) * x * x + 1.0;
    let y = 1.0 - x;
    let third = ((a + 2.0) * y - (a + 3.0)) * y * y + 1.0;
    [first, second, third, 1.0 - first - second - third]
}

fn cubic_weights() -> &'static [[i32; 16]] {
    static TABLE: std::sync::OnceLock<Vec<[i32; 16]>> = std::sync::OnceLock::new();
    TABLE.get_or_init(|| {
        let line: Vec<[f32; 4]> = (0..SUBPIXELS)
            .map(|i| cubic(i as f32 / SUBPIXELS as f32))
            .collect();
        let mut table = Vec::with_capacity(line.len() * line.len());
        for down in &line {
            for across in &line {
                let mut cell: [i32; 16] = std::array::from_fn(|i| {
                    (down[i / 4] * across[i % 4] * CUBIC_ONE as f32).round_ties_even() as i32
                });
                let over = cell.iter().sum::<i32>() - CUBIC_ONE;
                let middle = [10usize, 11, 14, 15];
                let fix = if over < 0 {
                    middle.into_iter().max_by_key(|&i| (cell[i], 16 - i))
                } else {
                    middle.into_iter().min_by_key(|&i| (cell[i], i))
                };
                if let Some(i) = fix {
                    cell[i] -= over;
                }
                table.push(cell);
            }
        }
        table
    })
}

fn solve(mut rows: [[f64; 9]; 8]) -> Option<[f64; 9]> {
    for col in 0..8 {
        let pivot = (col..8).max_by(|&a, &b| rows[a][col].abs().total_cmp(&rows[b][col].abs()))?;
        if rows[pivot][col].abs() < 1e-12 {
            return None;
        }
        rows.swap(col, pivot);
        let lead = rows[col];
        for (r, row) in rows.iter_mut().enumerate() {
            if r != col {
                let by = row[col] / lead[col];
                for (value, above) in row.iter_mut().zip(lead).skip(col) {
                    *value -= by * above;
                }
            }
        }
    }
    let mut out = [1.0; 9];
    for (i, value) in out.iter_mut().take(8).enumerate() {
        *value = rows[i][8] / rows[i][i];
    }
    Some(out)
}

fn back_to_picture(quad: &Quad, width: usize, height: usize) -> Option<[f64; 9]> {
    let (w, h) = (width as f64, height as f64);
    let corners = [[0.0, 0.0], [w, 0.0], [w, h], [0.0, h]];
    let mut rows = [[0.0; 9]; 8];
    for i in 0..4 {
        let [u, v] = corners[i];
        let [x, y] = quad[i].map(f64::from);
        rows[i] = [u, v, 1.0, 0.0, 0.0, 0.0, -u * x, -v * x, x];
        rows[i + 4] = [0.0, 0.0, 0.0, u, v, 1.0, -u * y, -v * y, y];
    }
    solve(rows)
}

fn edge(a: [i32; 2], b: [i32; 2]) -> f32 {
    let (dx, dy) = ((a[0] - b[0]) as f32, (a[1] - b[1]) as f32);
    (dx * dx + dy * dy).sqrt()
}

pub fn line_size(quad: &Quad) -> (usize, usize) {
    let width = edge(quad[0], quad[1]).max(edge(quad[2], quad[3])) as usize;
    let height = edge(quad[0], quad[3]).max(edge(quad[1], quad[2])) as usize;
    (width.max(1), height.max(1))
}

fn stands_up(width: usize, height: usize) -> bool {
    height as f64 / width as f64 >= ROTATE_ASPECT
}

pub fn line_aspect(quad: &Quad) -> f64 {
    let (w, h) = line_size(quad);
    if stands_up(w, h) {
        h as f64 / w as f64
    } else {
        w as f64 / h as f64
    }
}

fn quarter_turn(src: Bgr) -> Bgr {
    let (width, height) = (src.height, src.width);
    let mut data = Vec::with_capacity(src.data.len());
    for y in 0..height {
        for x in 0..width {
            let at = (x * src.width + (src.width - 1 - y)) * 3;
            data.extend_from_slice(&src.data[at..at + 3]);
        }
    }
    Bgr {
        width,
        height,
        data,
    }
}

fn sample(src: &Bgr, x: i32, y: i32, weights: &[i32; 16]) -> [u8; 3] {
    let (last_x, last_y) = (src.width as i32 - 1, src.height as i32 - 1);
    let mut sum = [0i32; 3];
    for down in 0..4 {
        let row = src.row((y + down - 1).clamp(0, last_y) as usize);
        for across in 0..4 {
            let at = (x + across - 1).clamp(0, last_x) as usize * 3;
            let w = weights[(down * 4 + across) as usize];
            for (total, value) in sum.iter_mut().zip(&row[at..at + 3]) {
                *total += i32::from(*value) * w;
            }
        }
    }
    sum.map(|v| ((v + (1 << (CUBIC_BITS - 1))) >> CUBIC_BITS).clamp(0, 255) as u8)
}

pub fn cut_line(src: &Bgr, quad: &Quad) -> Bgr {
    let (width, height) = line_size(quad);
    let mut data = vec![0u8; width * height * 3];
    if let Some(m) = back_to_picture(quad, width, height) {
        let weights = cubic_weights();
        for (y, row) in data.chunks_exact_mut(width * 3).enumerate() {
            for (x, px) in row.as_chunks_mut::<3>().0.iter_mut().enumerate() {
                let (u, v) = (x as f64, y as f64);
                let depth = m[6] * u + m[7] * v + m[8];
                let by = if depth == 0.0 {
                    0.0
                } else {
                    f64::from(SUBPIXELS) / depth
                };
                let at_x = ((m[0] * u + m[1] * v + m[2]) * by).round_ties_even() as i32;
                let at_y = ((m[3] * u + m[4] * v + m[5]) * by).round_ties_even() as i32;
                let cell = at_y.rem_euclid(SUBPIXELS) * SUBPIXELS + at_x.rem_euclid(SUBPIXELS);
                *px = sample(
                    src,
                    at_x.div_euclid(SUBPIXELS),
                    at_y.div_euclid(SUBPIXELS),
                    &weights[cell as usize],
                );
            }
        }
    }
    let line = Bgr {
        width,
        height,
        data,
    };
    if stands_up(width, height) {
        quarter_turn(line)
    } else {
        line
    }
}
