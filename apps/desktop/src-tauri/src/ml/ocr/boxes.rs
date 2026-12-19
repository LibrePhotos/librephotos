use std::f64::consts::PI;

use super::image::Quad;

pub const MIN_BOX_SIDE: f64 = 3.0;
const ARC_TOLERANCE: f64 = 0.25;
const SNAP: f64 = 1e-3;

type Point = [i32; 2];
type Corner = [f64; 2];

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BoxRules {
    pub thresh: f32,
    pub box_thresh: f64,
    pub unclip_ratio: f64,
    pub max_candidates: usize,
}

pub struct ProbMap<'a> {
    pub width: usize,
    pub height: usize,
    pub values: &'a [f32],
}

pub fn detector_size(width: usize, height: usize, max_side: usize) -> (usize, usize) {
    const MULTIPLE: usize = 32;
    let longest = width.max(height);
    let ratio = if longest > max_side {
        max_side as f64 / longest as f64
    } else {
        1.0
    };
    let fit = |side: usize| {
        let side = (side as f64 * ratio).round_ties_even().max(1.0) as usize;
        side.div_ceil(MULTIPLE) * MULTIPLE
    };
    (fit(width), fit(height))
}

const AROUND: [(i32, i32); 8] = [
    (0, 1),
    (-1, 1),
    (-1, 0),
    (-1, -1),
    (0, -1),
    (1, -1),
    (1, 0),
    (1, 1),
];

struct Marks {
    stride: usize,
    cells: Vec<i8>,
}

impl Marks {
    fn at(&self, x: i32, y: i32) -> usize {
        y as usize * self.stride + x as usize
    }

    fn neighbour(&self, [x, y]: Point, dir: usize) -> Option<Point> {
        let (dy, dx) = AROUND[dir];
        let to = [x + dx, y + dy];
        (self.cells[self.at(to[0], to[1])] != 0).then_some(to)
    }

    fn follow(&mut self, start: Point, from: usize) -> Vec<Point> {
        let first = (0..8)
            .map(|i| (from + 8 - i) % 8)
            .find_map(|dir| self.neighbour(start, dir).map(|p| (dir, p)));
        let Some((mut back, first)) = first else {
            let at = self.at(start[0], start[1]);
            self.cells[at] = -2;
            return vec![start];
        };
        let mut here = start;
        let mut points = Vec::new();
        loop {
            let mut right_is_empty = false;
            let mut next = None;
            for step in 1..=8 {
                let dir = (back + step) % 8;
                if let Some(to) = self.neighbour(here, dir) {
                    next = Some((dir, to));
                    break;
                }
                right_is_empty |= dir == 0;
            }
            let Some((dir, to)) = next else {
                return points;
            };
            let at = self.at(here[0], here[1]);
            if right_is_empty {
                self.cells[at] = -2;
            } else if self.cells[at] == 1 {
                self.cells[at] = 2;
            }
            points.push(here);
            if to == start && here == first {
                return points;
            }
            back = (dir + 4) % 8;
            here = to;
        }
    }
}

pub fn outlines(map: &ProbMap, thresh: f32) -> Vec<Vec<Point>> {
    let stride = map.width + 2;
    let mut marks = Marks {
        stride,
        cells: vec![0; stride * (map.height + 2)],
    };
    for (y, row) in map.values.chunks_exact(map.width).enumerate() {
        for (x, value) in row.iter().enumerate() {
            marks.cells[(y + 1) * stride + x + 1] = i8::from(*value > thresh);
        }
    }
    let mut found = Vec::new();
    for y in 1..=map.height as i32 {
        for x in 1..=map.width as i32 {
            let at = marks.at(x, y);
            let from = if marks.cells[at] == 1 && marks.cells[at - 1] == 0 {
                4
            } else if marks.cells[at] >= 1 && marks.cells[at + 1] == 0 {
                0
            } else {
                continue;
            };
            let mut points = marks.follow([x, y], from);
            for p in &mut points {
                *p = [p[0] - 1, p[1] - 1];
            }
            found.push(points);
        }
    }
    found.reverse();
    found
}

fn cross(o: Point, a: Point, b: Point) -> i64 {
    i64::from(a[0] - o[0]) * i64::from(b[1] - o[1])
        - i64::from(a[1] - o[1]) * i64::from(b[0] - o[0])
}

fn hull(mut points: Vec<Point>) -> Vec<Point> {
    points.sort_unstable();
    points.dedup();
    if points.len() < 3 {
        return points;
    }
    let mut out: Vec<Point> = Vec::new();
    let mut chain = |points: &mut dyn Iterator<Item = &Point>| {
        let floor = out.len();
        for p in points {
            while out.len() >= floor + 2 && cross(out[out.len() - 2], out[out.len() - 1], *p) <= 0 {
                out.pop();
            }
            out.push(*p);
        }
        out.pop();
    };
    chain(&mut points.iter());
    chain(&mut points.iter().rev());
    out
}

fn around_edge(hull: &[Point], a: Point, b: Point) -> ([Corner; 4], [f64; 2]) {
    let (dx, dy) = (f64::from(b[0] - a[0]), f64::from(b[1] - a[1]));
    let len = dx.hypot(dy);
    let along = [dx / len, dy / len];
    let mut low = [f64::MAX; 2];
    let mut high = [f64::MIN; 2];
    for p in hull {
        let (x, y) = (f64::from(p[0] - a[0]), f64::from(p[1] - a[1]));
        let at = [x * along[0] + y * along[1], y * along[0] - x * along[1]];
        for i in 0..2 {
            low[i] = low[i].min(at[i]);
            high[i] = high[i].max(at[i]);
        }
    }
    let corner = |s: f64, t: f64| {
        [
            f64::from(a[0]) + s * along[0] - t * along[1],
            f64::from(a[1]) + s * along[1] + t * along[0],
        ]
    };
    (
        [
            corner(low[0], low[1]),
            corner(high[0], low[1]),
            corner(high[0], high[1]),
            corner(low[0], high[1]),
        ],
        [high[0] - low[0], high[1] - low[1]],
    )
}

pub fn smallest_box(points: Vec<Point>) -> Option<([Corner; 4], f64)> {
    let hull = hull(points);
    if hull.len() < 3 {
        return None;
    }
    let (mut corners, size) = (0..hull.len())
        .map(|i| around_edge(&hull, hull[i], hull[(i + 1) % hull.len()]))
        .min_by(|a, b| (a.1[0] * a.1[1]).total_cmp(&(b.1[0] * b.1[1])))?;
    corners.sort_by(|a, b| {
        if (a[0] - b[0]).abs() < SNAP {
            a[1].total_cmp(&b[1])
        } else {
            a[0].total_cmp(&b[0])
        }
    });
    let pair = |a: Corner, b: Corner| if b[1] > a[1] { (a, b) } else { (b, a) };
    let (top_left, bottom_left) = pair(corners[0], corners[1]);
    let (top_right, bottom_right) = pair(corners[2], corners[3]);
    Some((
        [top_left, top_right, bottom_right, bottom_left],
        size[0].min(size[1]),
    ))
}

fn whole(v: f64) -> i32 {
    (v + SNAP.copysign(v)).trunc() as i32
}

fn draw_edge(spans: &mut [(i32, i32)], a: Point, b: Point) {
    let (dx, dy) = ((b[0] - a[0]).abs(), (b[1] - a[1]).abs());
    let (sx, sy) = ((b[0] - a[0]).signum(), (b[1] - a[1]).signum());
    let [mut x, mut y] = a;
    let mut err = dx - dy;
    loop {
        if let Some(span) = usize::try_from(y).ok().and_then(|y| spans.get_mut(y)) {
            *span = (span.0.min(x), span.1.max(x));
        }
        if [x, y] == b {
            return;
        }
        let twice = err * 2;
        if twice > -dy {
            err -= dy;
            x += sx;
        }
        if twice < dx {
            err += dx;
            y += sy;
        }
    }
}

pub fn box_score(map: &ProbMap, corners: &[Corner; 4]) -> f64 {
    let quad = corners.map(|c| c.map(whole));
    let mut spans = vec![(i32::MAX, i32::MIN); map.height];
    for i in 0..4 {
        draw_edge(&mut spans, quad[i], quad[(i + 1) % 4]);
    }
    let (mut sum, mut count) = (0.0f64, 0usize);
    for (row, (from, to)) in map.values.chunks_exact(map.width).zip(spans) {
        let from = from.max(0) as usize;
        let to = (to + 1).clamp(0, map.width as i32) as usize;
        if from < to {
            sum += row[from..to].iter().map(|v| f64::from(*v)).sum::<f64>();
            count += to - from;
        }
    }
    if count == 0 { 0.0 } else { sum / count as f64 }
}

pub fn area(points: &[Corner]) -> f64 {
    let twice: f64 = (0..points.len())
        .map(|i| {
            let (a, b) = (points[i], points[(i + 1) % points.len()]);
            a[0] * b[1] - a[1] * b[0]
        })
        .sum();
    twice.abs() / 2.0
}

fn perimeter(points: &[Corner]) -> f64 {
    (0..points.len())
        .map(|i| {
            let (a, b) = (points[i], points[(i + 1) % points.len()]);
            (a[0] - b[0]).hypot(a[1] - b[1])
        })
        .sum()
}

pub fn unclip_distance(corners: &[Corner], ratio: f64) -> f64 {
    let round = perimeter(corners);
    if round <= 0.0 {
        return 0.0;
    }
    area(corners) * ratio / round
}

pub fn widen(corners: &[Corner; 4], ratio: f64) -> Vec<Point> {
    let by = unclip_distance(corners, ratio);
    let mut quad: Vec<Corner> = corners
        .iter()
        .map(|c| c.map(|v| f64::from(whole(v))))
        .collect();
    quad.dedup();
    if quad.len() > 1 && quad.first() == quad.last() {
        quad.pop();
    }
    if quad.len() < 3 || area(&quad) == 0.0 || by <= 0.0 {
        return Vec::new();
    }
    let n = quad.len();
    let normal = |i: usize| {
        let (a, b) = (quad[i % n], quad[(i + 1) % n]);
        let len = (b[0] - a[0]).hypot(b[1] - a[1]);
        [(b[1] - a[1]) / len, (a[0] - b[0]) / len]
    };
    let steps = (PI / (1.0 - ARC_TOLERANCE.min(by * 0.25) / by).acos()).min(by * PI);
    let (sin, cos) = (2.0 * PI / steps).sin_cos();
    let per_radian = steps / (2.0 * PI);
    let mut out = Vec::new();
    let mut add = |at: Corner, to: Corner| {
        out.push([
            (at[0] + to[0] * by).round() as i32,
            (at[1] + to[1] * by).round() as i32,
        ]);
    };
    for (i, corner) in quad.iter().enumerate() {
        let (before, after) = (normal(i + n - 1), normal(i));
        let turn = before[0] * after[1] - before[1] * after[0];
        let along = before[0] * after[0] + before[1] * after[1];
        let arcs = (per_radian * turn.clamp(-1.0, 1.0).atan2(along).abs()).round();
        let mut to = before;
        for _ in 0..(arcs as usize).max(1) {
            add(*corner, to);
            to = [to[0] * cos - sin * to[1], to[0] * sin + to[1] * cos];
        }
        add(*corner, after);
    }
    out
}

fn clockwise(corners: [Corner; 4]) -> [Corner; 4] {
    let centre = [0, 1].map(|i| corners.iter().map(|c| c[i]).sum::<f64>() / 4.0);
    let angle = |c: &Corner| (c[1] - centre[1]).atan2(c[0] - centre[0]);
    let mut sorted = corners;
    sorted.sort_by(|a, b| angle(a).total_cmp(&angle(b)));
    let sum = |c: &Corner| c[0] + c[1];
    let start = (1..4).fold(0, |best, i| {
        if sum(&sorted[i]) < sum(&sorted[best]) - SNAP {
            i
        } else {
            best
        }
    });
    sorted.rotate_left(start);
    sorted
}

fn text_box(map: &ProbMap, outline: Vec<Point>, rules: &BoxRules) -> Option<[Corner; 4]> {
    let (corners, side) = smallest_box(outline)?;
    if side < MIN_BOX_SIDE || box_score(map, &corners) < rules.box_thresh {
        return None;
    }
    let (corners, side) = smallest_box(widen(&corners, rules.unclip_ratio))?;
    (side >= MIN_BOX_SIDE + 2.0).then(|| clockwise(corners))
}

pub fn text_boxes(map: &ProbMap, rules: &BoxRules, width: usize, height: usize) -> Vec<Quad> {
    let scale = [
        width as f64 / map.width as f64,
        height as f64 / map.height as f64,
    ];
    let most = [width as f64, height as f64];
    outlines(map, rules.thresh)
        .into_iter()
        .take(rules.max_candidates)
        .filter_map(|outline| text_box(map, outline, rules))
        .map(|corners| {
            corners.map(|c| {
                [0, 1].map(|i| (c[i] * scale[i]).round_ties_even().clamp(0.0, most[i]) as i32)
            })
        })
        .collect()
}

pub fn text_area_fraction(boxes: &[Quad], width: usize, height: usize) -> f64 {
    let picture = width as f64 * height as f64;
    if picture <= 0.0 {
        return 0.0;
    }
    let total: f64 = boxes
        .iter()
        .map(|b| area(&b.map(|p| p.map(f64::from))))
        .sum();
    (total / picture).min(1.0)
}
