use std::path::Path;

use crate::pixels::{PixFmt, Pixels};

pub const HAMMING_THRESHOLD: u32 = 10;

const HIGHFREQ_FACTOR: usize = 4;
const ZERO_SNAP: f64 = 1e-9;
const PRECISION_BITS: u32 = 32 - 8 - 2;
const LANCZOS_SUPPORT: f64 = 3.0;

pub fn luma_of(px: &Pixels) -> Vec<u8> {
    let bpp = px.format.bytes_per_pixel();
    let (r, g, b) = match px.format {
        PixFmt::Rgb8 | PixFmt::Rgba8 => (0, 1, 2),
        PixFmt::Bgr8 | PixFmt::Bgrx8 => (2, 1, 0),
    };
    px.data
        .chunks_exact(bpp)
        .map(|p| l24(p[r], p[g], p[b]))
        .collect()
}

pub fn l24(r: u8, g: u8, b: u8) -> u8 {
    ((r as u32 * 19595 + g as u32 * 38470 + b as u32 * 7471 + 0x8000) >> 16) as u8
}

fn sinc(x: f64) -> f64 {
    if x == 0.0 {
        return 1.0;
    }
    let x = x * std::f64::consts::PI;
    x.sin() / x
}

fn lanczos(x: f64) -> f64 {
    if (-LANCZOS_SUPPORT..LANCZOS_SUPPORT).contains(&x) {
        sinc(x) * sinc(x / 3.0)
    } else {
        0.0
    }
}

struct Coeffs {
    ksize: usize,
    bounds: Vec<(usize, usize)>,
    weights: Vec<i32>,
}

fn coefficients(in_size: usize, out_size: usize) -> Coeffs {
    let scale = in_size as f32 as f64 / out_size as f64;
    let filterscale = scale.max(1.0);
    let support = LANCZOS_SUPPORT * filterscale;
    let ksize = support.ceil() as usize * 2 + 1;
    let mut bounds = Vec::with_capacity(out_size);
    let mut weights = vec![0i32; out_size * ksize];
    for xx in 0..out_size {
        let center = (xx as f64 + 0.5) * scale;
        let ss = 1.0 / filterscale;
        let xmin = ((center - support + 0.5) as i64).max(0) as usize;
        let xmax = ((center + support + 0.5) as i64).min(in_size as i64) as usize - xmin;
        let mut k = vec![0f64; ksize];
        let mut ww = 0.0;
        for (x, slot) in k.iter_mut().enumerate().take(xmax) {
            let w = lanczos((x as f64 + xmin as f64 - center + 0.5) * ss);
            *slot = w;
            ww += w;
        }
        for (x, w) in k.iter().enumerate() {
            let w = if x < xmax && ww != 0.0 { w / ww } else { *w };
            let fixed = w * (1u32 << PRECISION_BITS) as f64;
            weights[xx * ksize + x] = if w < 0.0 {
                (fixed - 0.5) as i32
            } else {
                (fixed + 0.5) as i32
            };
        }
        bounds.push((xmin, xmax));
    }
    Coeffs {
        ksize,
        bounds,
        weights,
    }
}

fn clip8(v: i32) -> u8 {
    if v >= (1 << PRECISION_BITS << 8) {
        255
    } else if v <= 0 {
        0
    } else {
        (v >> PRECISION_BITS) as u8
    }
}

fn convolve(src: impl Fn(usize) -> u8, c: &Coeffs, i: usize) -> u8 {
    let (min, len) = c.bounds[i];
    let k = &c.weights[i * c.ksize..i * c.ksize + len];
    let mut ss: i32 = 1 << (PRECISION_BITS - 1);
    for (x, weight) in k.iter().enumerate() {
        ss = ss.wrapping_add(src(min + x) as i32 * weight);
    }
    clip8(ss)
}

pub fn lanczos_resize(luma: &[u8], w: usize, h: usize, tw: usize, th: usize) -> Vec<u8> {
    let horiz = coefficients(w, tw);
    let vert = coefficients(h, th);
    let first = vert.bounds[0].0;
    let last = vert.bounds[th - 1].0 + vert.bounds[th - 1].1;
    let (mid, mid_w, row0) = if tw != w {
        let rows = last - first;
        let mut out = vec![0u8; tw * rows];
        for y in 0..rows {
            let row = &luma[(y + first) * w..(y + first + 1) * w];
            for x in 0..tw {
                out[y * tw + x] = convolve(|i| row[i], &horiz, x);
            }
        }
        (out, tw, first)
    } else {
        (luma.to_vec(), w, 0)
    };
    if th == h && tw != w {
        return mid;
    }
    let mut out = vec![0u8; mid_w * th];
    for y in 0..th {
        for x in 0..mid_w {
            out[y * mid_w + x] = convolve(|i| mid[(i - row0) * mid_w + x], &vert, y);
        }
    }
    out
}

fn dct_matrix(size: usize) -> Vec<f64> {
    let mut m = vec![0f64; size * size];
    for k in 0..size {
        for i in 0..size {
            m[k * size + i] = 2.0
                * (std::f64::consts::PI * k as f64 * (2 * i + 1) as f64 / (2 * size) as f64).cos();
        }
    }
    m
}

pub fn phash_bits(luma: &[u8], w: usize, h: usize, hash_size: usize) -> Vec<bool> {
    let size = hash_size * HIGHFREQ_FACTOR;
    let px: Vec<f64> = lanczos_resize(luma, w, h, size, size)
        .into_iter()
        .map(f64::from)
        .collect();
    let d = dct_matrix(size);
    let mut left = vec![0f64; size * size];
    for r in 0..size {
        for c in 0..size {
            let mut s = 0.0;
            for k in 0..size {
                s += d[r * size + k] * px[k * size + c];
            }
            left[r * size + c] = s;
        }
    }
    let mut low = Vec::with_capacity(hash_size * hash_size);
    for r in 0..hash_size {
        for c in 0..hash_size {
            let mut s = 0.0;
            for k in 0..size {
                s += left[r * size + k] * d[c * size + k];
            }
            low.push(if s.abs() < ZERO_SNAP { 0.0 } else { s });
        }
    }
    let mut sorted = low.clone();
    sorted.sort_by(f64::total_cmp);
    let n = sorted.len();
    let median = if n % 2 == 1 {
        sorted[n / 2]
    } else {
        (sorted[n / 2 - 1] + sorted[n / 2]) / 2.0
    };
    low.into_iter().map(|v| v > median).collect()
}

pub fn bits_hex(bits: &[bool]) -> String {
    let digits = bits.len().div_ceil(4);
    let pad = digits * 4 - bits.len();
    let mut out = String::with_capacity(digits);
    let mut acc = 0u8;
    let mut n = pad;
    for &b in bits {
        acc = (acc << 1) | b as u8;
        n += 1;
        if n == 4 {
            out.push(char::from_digit(acc as u32, 16).unwrap_or('0'));
            acc = 0;
            n = 0;
        }
    }
    out
}

pub fn phash_luma(luma: &[u8], w: usize, h: usize) -> Option<String> {
    (w > 0 && h > 0 && luma.len() == w * h).then(|| bits_hex(&phash_bits(luma, w, h, 8)))
}

pub fn phash_pixels(px: &Pixels) -> Option<String> {
    phash_luma(&luma_of(px), px.width as usize, px.height as usize)
}

pub fn phash_file(path: &Path) -> Result<String, String> {
    let px = crate::decode::pixels(path, crate::request::THUMB_EDGE)?;
    phash_pixels(&px).ok_or_else(|| format!("{}: nothing decoded", path.display()))
}

pub fn parse_hex64(hex: &str) -> Option<u64> {
    (hex.len() == 16)
        .then(|| u64::from_str_radix(hex, 16).ok())
        .flatten()
}

struct UnionFind {
    parent: Vec<usize>,
    rank: Vec<u8>,
}

impl UnionFind {
    fn new(n: usize) -> UnionFind {
        UnionFind {
            parent: (0..n).collect(),
            rank: vec![0; n],
        }
    }

    fn find(&mut self, x: usize) -> usize {
        let mut root = x;
        while self.parent[root] != root {
            root = self.parent[root];
        }
        let mut at = x;
        while self.parent[at] != root {
            let next = self.parent[at];
            self.parent[at] = root;
            at = next;
        }
        root
    }

    fn union(&mut self, a: usize, b: usize) {
        let (mut pa, mut pb) = (self.find(a), self.find(b));
        if pa == pb {
            return;
        }
        if self.rank[pa] < self.rank[pb] {
            std::mem::swap(&mut pa, &mut pb);
        }
        self.parent[pb] = pa;
        if self.rank[pa] == self.rank[pb] {
            self.rank[pa] += 1;
        }
    }
}

fn close(a: u64, b: u64, threshold: u32) -> bool {
    (a ^ b).count_ones() <= threshold
}

fn grouped(uf: &mut UnionFind, n: usize, member: impl Fn(usize) -> bool) -> Vec<Vec<usize>> {
    let mut by_root: std::collections::BTreeMap<usize, Vec<usize>> = Default::default();
    for x in (0..n).filter(|&x| member(x)) {
        let root = uf.find(x);
        by_root.entry(root).or_default().push(x);
    }
    let mut out: Vec<Vec<usize>> = by_root.into_values().filter(|g| g.len() > 1).collect();
    out.sort_unstable_by_key(|g| g[0]);
    out
}

pub fn group_hashes(hashes: &[Option<u64>], threshold: u32) -> Vec<Vec<usize>> {
    let known: Vec<(usize, u64)> = hashes
        .iter()
        .enumerate()
        .filter_map(|(i, h)| h.map(|h| (i, h)))
        .collect();
    let threads = std::thread::available_parallelism()
        .map_or(1, |n| n.get())
        .clamp(1, 8);
    let chunk = known.len().div_ceil(threads * 8).max(64);
    let next = std::sync::atomic::AtomicUsize::new(0);
    let n = hashes.len();
    let mut uf = UnionFind::new(n);
    std::thread::scope(|s| {
        let workers: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut mine = UnionFind::new(n);
                    loop {
                        let start = next.fetch_add(chunk, std::sync::atomic::Ordering::Relaxed);
                        if start >= known.len() {
                            break;
                        }
                        for a in start..(start + chunk).min(known.len()) {
                            let (ia, ha) = known[a];
                            for &(ib, hb) in &known[a + 1..] {
                                if close(ha, hb, threshold) {
                                    mine.union(ia, ib);
                                }
                            }
                        }
                    }
                    mine
                })
            })
            .collect();
        for w in workers {
            let mut mine = w.join().unwrap_or_else(|e| std::panic::resume_unwind(e));
            for x in 0..n {
                let root = mine.find(x);
                if root != x {
                    uf.union(x, root);
                }
            }
        }
    });
    grouped(&mut uf, n, |x| hashes[x].is_some())
}

pub fn visual_groups(hashes: &[Option<String>], threshold: u32) -> Vec<Vec<usize>> {
    let parsed: Vec<Option<u64>> = hashes
        .iter()
        .map(|h| h.as_deref().and_then(parse_hex64))
        .collect();
    group_hashes(&parsed, threshold)
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/phash");
    const E2E: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../deploy/e2e/photos");

    const IMAGEHASH_VALUES: [(&str, &str); 11] = [
        ("horizontal_gradient", "aa00000000000000"),
        ("diagonal_gradient", "813d53bc5ba46b94"),
        ("radial_gradient", "ee989837e69ac819"),
        ("mandelbrot", "c4e41b9a63736467"),
        ("grey_noise", "dd592a7a14b4c35a"),
        ("colour_noise", "afd04f96ca1c450f"),
        ("photo_like", "e207bc39b9489e4e"),
        ("photo_like_with_alpha", "e207bc39b9489e4e"),
        ("flat", "8000000000000000"),
        ("nearly_flat", "8000000000000000"),
        ("low_contrast", "ff8a94a2c1a2d688"),
    ];

    const E2E_VALUES: [(&str, &str); 8] = [
        ("e2e_01.jpg", "c5113a6fc5103b6f"),
        ("e2e_02.jpg", "c6a93996c6a93b86"),
        ("e2e_03.jpg", "c69139c6c4b93bc6"),
        ("e2e_04.jpg", "c6a13986c6f97986"),
        ("e2e_05.jpg", "c69139cec6913bc6"),
        ("e2e_06.jpg", "c6593966c6993966"),
        ("e2e_07.jpg", "c79438cbc5943b4b"),
        ("e2e_08.jpg", "c6b139c6c6b139c6"),
    ];

    fn luma(path: &str) -> (Vec<u8>, usize, usize) {
        let img = image::open(path).unwrap();
        let (w, h) = (img.width() as usize, img.height() as usize);
        let luma = match img {
            image::DynamicImage::ImageLuma8(g) => g.into_raw(),
            other => other
                .to_rgb8()
                .pixels()
                .map(|p| l24(p[0], p[1], p[2]))
                .collect(),
        };
        (luma, w, h)
    }

    fn fixture(name: &str) -> (Vec<u8>, usize, usize) {
        luma(&format!("{FIXTURES}/{name}.png"))
    }

    fn hash_of(name: &str, size: usize) -> String {
        let (l, w, h) = fixture(name);
        bits_hex(&phash_bits(&l, w, h, size))
    }

    fn distance(a: &str, b: &str) -> u32 {
        (parse_hex64(a).unwrap() ^ parse_hex64(b).unwrap()).count_ones()
    }

    #[test]
    fn gives_the_servers_hash_of_each_generated_image() {
        for (name, expected) in IMAGEHASH_VALUES {
            assert_eq!(hash_of(name, 8), expected, "{name}");
        }
    }

    #[test]
    fn gives_the_servers_hash_at_other_sizes() {
        assert_eq!(hash_of("photo_like", 4), "e0b3");
        assert_eq!(
            hash_of("photo_like", 16),
            "e2aba775bdcc3b88b9544863be675eca95956c3994374bec83186c3b93024386"
        );
        assert_eq!(hash_of("mandelbrot", 2), "a");
        assert_eq!(
            hash_of("mandelbrot", 12),
            "c4ee4a1b19a961673766d6764763c938e849"
        );
    }

    #[test]
    fn snaps_rounding_noise_of_a_two_level_image_like_the_server() {
        assert_eq!(hash_of("flat_with_block", 8), "f0f0f0f000070707");
    }

    #[test]
    fn hashes_the_e2e_photos_within_a_few_bits_of_the_server() {
        for (name, expected) in E2E_VALUES {
            let (l, w, h) = luma(&format!("{E2E}/{name}"));
            let ours = phash_luma(&l, w, h).unwrap();
            assert!(
                distance(&ours, expected) <= 3,
                "{name}: {ours} vs {expected}"
            );
        }
    }

    #[test]
    fn hashes_a_downscaled_copy_within_the_threshold() {
        let (l, w, h) = fixture("photo_like");
        let small = lanczos_resize(&l, w, h, w / 3, h / 3);
        let a = phash_luma(&l, w, h).unwrap();
        let b = phash_luma(&small, w / 3, h / 3).unwrap();
        assert!(distance(&a, &b) <= HAMMING_THRESHOLD);
    }

    #[test]
    fn luma_is_the_itu_601_weighting_pillow_uses() {
        assert_eq!(l24(255, 255, 255), 255);
        assert_eq!(l24(0, 0, 0), 0);
        assert_eq!(l24(255, 0, 0), 76);
        assert_eq!(l24(0, 255, 0), 150);
        assert_eq!(l24(0, 0, 255), 29);
    }

    #[test]
    fn groups_pairs_within_the_threshold_transitively() {
        let a = Some("ffffffffffffffff".to_string());
        let b = Some("fffffffffffff000".to_string());
        let c = Some("ffffffffff000000".to_string());
        let d = Some("0000000000000000".to_string());
        let groups = visual_groups(&[a, None, b, d, c], 12);
        assert_eq!(groups, vec![vec![0, 2, 4]]);
        let none: Vec<Vec<usize>> = Vec::new();
        assert_eq!(
            visual_groups(
                &[
                    Some("ffffffffffffffff".into()),
                    Some("0000000000000000".into())
                ],
                10
            ),
            none
        );
    }

    #[test]
    fn a_threshold_is_inclusive() {
        assert_eq!(
            group_hashes(&[Some(0u64), Some(0x3ff)], 10),
            vec![vec![0, 1]]
        );
        let none: Vec<Vec<usize>> = Vec::new();
        assert_eq!(group_hashes(&[Some(0u64), Some(0x7ff)], 10), none);
    }

    fn naive_groups(hashes: &[Option<u64>], threshold: u32) -> Vec<Vec<usize>> {
        let mut uf = UnionFind::new(hashes.len());
        for (i, a) in hashes.iter().enumerate() {
            for (j, b) in hashes.iter().enumerate().skip(i + 1) {
                if let (Some(a), Some(b)) = (a, b)
                    && close(*a, *b, threshold)
                {
                    uf.union(i, j);
                }
            }
        }
        grouped(&mut uf, hashes.len(), |x| hashes[x].is_some())
    }

    #[test]
    fn threaded_grouping_matches_a_naive_one() {
        let mut seed = 0x2545_f491_4f6c_dd1du64;
        let mut next = || {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed
        };
        let bases: Vec<u64> = (0..40).map(|_| next()).collect();
        let hashes: Vec<Option<u64>> = (0..1500)
            .map(|i| {
                if i % 37 == 0 {
                    return None;
                }
                let base = bases[(next() % bases.len() as u64) as usize];
                let flips = (0..(next() % 8)).fold(0u64, |m, _| m | 1 << (next() % 64));
                Some(base ^ flips)
            })
            .collect();
        let threaded = group_hashes(&hashes, 10);
        assert!(threaded.len() > 1);
        assert_eq!(threaded, naive_groups(&hashes, 10));
    }

    #[test]
    fn ignores_hashes_that_are_not_64_bits() {
        assert_eq!(parse_hex64("abc"), None);
        assert_eq!(parse_hex64("zzzzzzzzzzzzzzzz"), None);
        assert_eq!(parse_hex64("8000000000000000"), Some(1 << 63));
    }
}
