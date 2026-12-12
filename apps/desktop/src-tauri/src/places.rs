use std::f64::consts::PI;
use std::io::Read;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

const DATA: &[u8] = include_bytes!("../data/places.bin");
const MAGIC: &[u8] = b"LPPLACE1";
const SCALE: f64 = 1_048_576.0;
const EARTH_RADIUS_KM: f64 = 6371.0;
pub const MAX_DISTANCE_KM: f64 = 50.0;
pub const MAX_POINTS: usize = 4096;
pub const MAX_HITS: usize = 20;
const KEY_SEPARATOR: char = '\u{1f}';

#[derive(Debug, Clone, Copy)]
struct Town {
    lat: u32,
    lon: u32,
    country: u8,
    region: u16,
    subregion: u16,
    population: u16,
}

pub struct Places {
    pub source: String,
    towns: Vec<Town>,
    names: Vec<String>,
    keys: Vec<String>,
    countries: Vec<(String, String)>,
    regions: Vec<String>,
    subregions: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    pub town: String,
    pub subregion: String,
    pub region: String,
    pub country: String,
    pub country_code: String,
    pub lat: f64,
    pub lon: f64,
    pub distance_km: f64,
}

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Point {
    pub lat: f64,
    pub lon: f64,
}

struct Reader<'a> {
    data: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        let end = self.at.checked_add(n).filter(|&e| e <= self.data.len());
        let end = end.ok_or("the place names are cut short")?;
        let out = &self.data[self.at..end];
        self.at = end;
        Ok(out)
    }

    fn u32(&mut self) -> Result<u32, String> {
        let b = self.take(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }

    fn lines(&mut self) -> Result<Vec<String>, String> {
        let len = self.u32()? as usize;
        let text = std::str::from_utf8(self.take(len)?).map_err(|e| e.to_string())?;
        Ok(text.split('\n').map(str::to_string).collect())
    }

    fn column(&mut self, n: usize, width: usize) -> Result<Vec<u32>, String> {
        let raw = self.take(n * width)?;
        Ok(raw
            .chunks_exact(width)
            .map(|c| match width {
                1 => c[0] as u32,
                2 => u16::from_le_bytes([c[0], c[1]]) as u32,
                _ => u32::from_le_bytes([c[0], c[1], c[2], c[3]]),
            })
            .collect())
    }
}

fn narrow<T: TryFrom<u32>>(v: u32) -> Result<T, String> {
    T::try_from(v).map_err(|_| "a place index is out of range".to_string())
}

impl Places {
    pub fn decode(compressed: &[u8]) -> Result<Places, String> {
        let mut raw = Vec::new();
        flate2::read::DeflateDecoder::new(compressed)
            .read_to_end(&mut raw)
            .map_err(|e| e.to_string())?;
        let mut r = Reader { data: &raw, at: 0 };
        if r.take(MAGIC.len())? != MAGIC {
            return Err("not a place names file".into());
        }
        let n = r.u32()? as usize;
        let counts = [r.u32()? as usize, r.u32()? as usize, r.u32()? as usize];
        let source = r.lines()?.join(" ");
        let countries: Vec<(String, String)> = r
            .lines()?
            .into_iter()
            .map(|c| match c.char_indices().nth(2) {
                Some((at, _)) => (c[..at].to_string(), c[at..].to_string()),
                None => (c.clone(), String::new()),
            })
            .collect();
        let regions = r.lines()?;
        let subregions = r.lines()?;
        let named = r.lines()?;
        if countries.len() != counts[0]
            || regions.len() != counts[1]
            || subregions.len() != counts[2]
            || named.len() != n
        {
            return Err("the place names file does not add up".into());
        }
        let lat_steps = r.column(n, 4)?;
        let lons = r.column(n, 4)?;
        let country = r.column(n, 1)?;
        let region = r.column(n, 2)?;
        let subregion = r.column(n, 2)?;
        let population = r.column(n, 2)?;
        let mut towns = Vec::with_capacity(n);
        let mut lat = 0u32;
        for i in 0..n {
            lat = lat.wrapping_add(lat_steps[i]);
            let town = Town {
                lat,
                lon: lons[i],
                country: narrow(country[i])?,
                region: narrow(region[i])?,
                subregion: narrow(subregion[i])?,
                population: narrow(population[i])?,
            };
            if (town.country as usize) >= countries.len()
                || (town.region as usize) >= regions.len()
                || (town.subregion as usize) >= subregions.len()
            {
                return Err("a place index is out of range".into());
            }
            towns.push(town);
        }
        let (names, keys) = named
            .into_iter()
            .map(|entry| match entry.split_once(KEY_SEPARATOR) {
                Some((name, key)) => (name.to_string(), key.to_string()),
                None => {
                    let key = entry.to_lowercase();
                    (entry, key)
                }
            })
            .unzip();
        Ok(Places {
            source,
            towns,
            names,
            keys,
            countries,
            regions,
            subregions,
        })
    }

    pub fn len(&self) -> usize {
        self.towns.len()
    }

    pub fn is_empty(&self) -> bool {
        self.towns.is_empty()
    }

    fn place(&self, i: usize, distance_km: f64) -> Place {
        let t = self.towns[i];
        let (code, country) = &self.countries[t.country as usize];
        Place {
            town: self.names[i].clone(),
            subregion: self.subregions[t.subregion as usize].clone(),
            region: self.regions[t.region as usize].clone(),
            country: country.clone(),
            country_code: code.clone(),
            lat: t.lat as f64 * 180.0 / SCALE - 90.0,
            lon: t.lon as f64 * 360.0 / SCALE - 180.0,
            distance_km,
        }
    }

    pub fn nearest(&self, lat: f64, lon: f64, max_km: f64) -> Option<Place> {
        if !(lat.is_finite() && lon.is_finite())
            || !(-90.0..=90.0).contains(&lat)
            || !(-180.0..=180.0).contains(&lon)
            || self.towns.is_empty()
        {
            return None;
        }
        let mut min_u = max_km / (2.0 * EARTH_RADIUS_KM);
        let mut min_c = max_km * SCALE / (PI * EARTH_RADIUS_KM);
        let mut qlat = (((lat + 90.0) / 180.0 * SCALE + 0.5) as i64 & 0xfffff) as u32;
        let qlon = (((lon + 180.0) / 360.0 * SCALE + 0.5) as i64 & 0xfffff) as u32;
        if qlat == 0 {
            qlat = if lat < 0.0 { 1 } else { 0xfffff };
        }
        let (mut n0, mut n1) = (0usize, self.towns.len() - 1);
        while n1 - n0 > 1 {
            let n = (n0 + n1) / 2;
            let t = self.towns[n];
            if (qlat, qlon) <= (t.lat, t.lon) {
                n1 = n;
            } else {
                n0 = n;
            }
        }
        let p0 = qlat as f64 * PI / SCALE - PI / 2.0;
        let t0 = qlon as f64 * PI / (SCALE / 2.0) - PI;
        let cp0 = p0.cos();
        let mut best: Option<(usize, f64)> = None;
        let mut visit = |i: usize, min_u: &mut f64, min_c: &mut f64| -> bool {
            let t = self.towns[i];
            if (t.lat as f64 - qlat as f64).abs() > *min_c {
                return false;
            }
            let p1 = t.lat as f64 * PI / SCALE - PI / 2.0;
            let t1 = t.lon as f64 * PI / (SCALE / 2.0) - PI;
            let sp = ((p1 - p0) / 2.0).sin();
            let st = ((t1 - t0) / 2.0).sin();
            let a = sp * sp + cp0 * p1.cos() * st * st;
            let dist_u = a.sqrt().atan2((1.0 - a).sqrt());
            if dist_u <= *min_u {
                *min_u = dist_u;
                *min_c = dist_u * 2.0 * SCALE / PI;
                best = Some((i, dist_u));
            }
            true
        };
        for i in (0..=n0).rev() {
            if !visit(i, &mut min_u, &mut min_c) {
                break;
            }
        }
        if n1 != n0 {
            for i in n1..self.towns.len() {
                if !visit(i, &mut min_u, &mut min_c) {
                    break;
                }
            }
        }
        let (i, dist_u) = best?;
        let km = (2.0 * EARTH_RADIUS_KM * dist_u * 100.0).round() / 100.0;
        Some(self.place(i, km))
    }

    pub fn search(&self, query: &str, limit: usize) -> Vec<Place> {
        let words = words_of(&fold(query));
        if words.is_empty() {
            return Vec::new();
        }
        let region_words: Vec<Vec<String>> =
            self.regions.iter().map(|r| words_of(&fold(r))).collect();
        let country_words: Vec<Vec<String>> = self
            .countries
            .iter()
            .map(|(_, c)| words_of(&fold(c)))
            .collect();
        let mut hits: Vec<(bool, u16, usize)> = Vec::new();
        for (i, t) in self.towns.iter().enumerate() {
            let key = &self.keys[i];
            let first = words
                .first()
                .is_some_and(|w| word_iter(key).any(|o| o.starts_with(w.as_str())));
            if !first {
                continue;
            }
            let found = words.iter().all(|w| {
                word_iter(key).any(|o| o.starts_with(w.as_str()))
                    || region_words[t.region as usize]
                        .iter()
                        .any(|o| o.starts_with(w.as_str()))
                    || country_words[t.country as usize]
                        .iter()
                        .any(|o| o.starts_with(w.as_str()))
            });
            if found {
                let exact = word_iter(key).eq(words.iter().map(String::as_str));
                hits.push((exact, t.population, i));
            }
        }
        hits.sort_by(|a, b| {
            b.0.cmp(&a.0)
                .then_with(|| population_of(b.1).cmp(&population_of(a.1)))
                .then_with(|| a.2.cmp(&b.2))
        });
        hits.into_iter()
            .take(limit.min(MAX_HITS))
            .map(|(_, _, i)| self.place(i, 0.0))
            .collect()
    }
}

pub fn fold(text: &str) -> String {
    text.nfd()
        .filter(|c| !is_combining_mark(*c))
        .collect::<String>()
        .to_lowercase()
}

fn population_of(code: u16) -> u64 {
    (code / 10) as u64 * 10u64.pow((code % 10) as u32)
}

fn word_iter(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
}

fn words_of(text: &str) -> Vec<String> {
    word_iter(text).map(str::to_string).collect()
}

static PLACES: OnceLock<Result<Places, String>> = OnceLock::new();

pub fn places() -> Result<&'static Places, String> {
    PLACES
        .get_or_init(|| Places::decode(DATA))
        .as_ref()
        .map_err(Clone::clone)
}

pub fn lookup(points: &[Point]) -> Result<Vec<Option<Place>>, String> {
    if points.len() > MAX_POINTS {
        return Err(format!("at most {MAX_POINTS} points at a time"));
    }
    let p = places()?;
    Ok(points
        .iter()
        .map(|pt| p.nearest(pt.lat, pt.lon, MAX_DISTANCE_KM))
        .collect())
}

pub fn search(query: &str, limit: usize) -> Result<Vec<Place>, String> {
    Ok(places()?.search(query, limit))
}

pub fn version() -> Result<String, String> {
    Ok(format!(
        "{} {:08x}",
        places()?.source,
        crc32fast::hash(DATA)
    ))
}

#[tauri::command]
pub async fn places_lookup(points: Vec<Point>) -> Result<Vec<Option<Place>>, String> {
    crate::blocking(move || lookup(&points)).await
}

#[tauri::command]
pub async fn places_search(query: String, limit: usize) -> Result<Vec<Place>, String> {
    crate::blocking(move || search(&query, limit)).await
}

#[tauri::command]
pub async fn places_version() -> Result<String, String> {
    crate::blocking(version).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn town(lat: f64, lon: f64) -> Option<String> {
        places()
            .unwrap()
            .nearest(lat, lon, MAX_DISTANCE_KM)
            .map(|p| p.town)
    }

    #[test]
    fn the_bundled_file_reads() {
        let p = places().unwrap();
        assert!(p.len() > 100_000);
        assert!(p.source.starts_with("GeoNames "));
        assert!(
            p.towns
                .windows(2)
                .all(|w| (w[0].lat, w[0].lon) <= (w[1].lat, w[1].lon))
        );
    }

    #[test]
    fn zermatt_has_every_level_like_the_server() {
        let place = places()
            .unwrap()
            .nearest(46.0207, 7.7591, MAX_DISTANCE_KM)
            .unwrap();
        assert_eq!(place.town, "Zermatt");
        assert_eq!(place.subregion, "Visp District");
        assert_eq!(place.region, "Valais");
        assert_eq!(place.country, "Switzerland");
        assert_eq!(place.country_code, "CH");
        assert!(place.distance_km < 2.0);
        assert!((place.lat - 46.02).abs() < 0.05 && (place.lon - 7.75).abs() < 0.05);
    }

    #[test]
    fn central_berlin_is_berlin_not_a_section_of_it() {
        assert_eq!(town(52.5172, 13.4146).as_deref(), Some("Berlin"));
    }

    #[test]
    fn no_town_within_50_km_is_no_place() {
        assert_eq!(town(40.0, -35.0), None);
        let far = places().unwrap().nearest(40.0, -35.0, 20_000.0).unwrap();
        assert_eq!(far.country, "Portugal");
    }

    #[test]
    fn known_towns_and_their_regions() {
        let p = places().unwrap();
        let munich = p.nearest(48.137, 11.575, MAX_DISTANCE_KM).unwrap();
        assert_eq!(
            (
                munich.town.as_str(),
                munich.region.as_str(),
                munich.country.as_str()
            ),
            ("Munich", "Bavaria", "Germany")
        );
        let lisbon = p.nearest(38.7223, -9.1393, MAX_DISTANCE_KM).unwrap();
        assert_eq!(
            (lisbon.town.as_str(), lisbon.region.as_str()),
            ("Lisbon", "Lisbon")
        );
        let opera = p.nearest(-33.8568, 151.2153, MAX_DISTANCE_KM).unwrap();
        assert_eq!(
            (
                opera.town.as_str(),
                opera.subregion.as_str(),
                opera.region.as_str()
            ),
            ("The Rocks", "Sydney", "New South Wales")
        );
        assert_eq!(town(35.6586, 139.7454).as_deref(), Some("Minato City"));
    }

    #[test]
    fn the_poles_the_date_line_and_bad_points() {
        assert_eq!(town(90.0, 0.0), None);
        assert_eq!(town(-90.0, 180.0), None);
        assert_eq!(town(-17.0, 179.99), None);
        let across = places().unwrap().nearest(-16.43, -179.99, 200.0).unwrap();
        assert_eq!(across.town, "Labasa");
        assert!(across.distance_km > 60.0 && across.distance_km < 80.0);
        assert_eq!(town(f64::NAN, 0.0), None);
        assert_eq!(town(91.0, 0.0), None);
        assert_eq!(town(0.0, 181.0), None);
    }

    #[test]
    fn a_lookup_of_many_points_answers_in_order() {
        let answers = lookup(&[
            Point {
                lat: 52.5172,
                lon: 13.4146,
            },
            Point {
                lat: 40.0,
                lon: -35.0,
            },
            Point {
                lat: 46.0207,
                lon: 7.7591,
            },
        ])
        .unwrap();
        let towns: Vec<Option<&str>> = answers
            .iter()
            .map(|a| a.as_ref().map(|p| p.town.as_str()))
            .collect();
        assert_eq!(towns, [Some("Berlin"), None, Some("Zermatt")]);
        assert!(lookup(&vec![Point { lat: 0.0, lon: 0.0 }; MAX_POINTS + 1]).is_err());
    }

    #[test]
    fn search_finds_towns_by_name_biggest_first() {
        let p = places().unwrap();
        let hits = p.search("paris", 5);
        assert_eq!(hits[0].town, "Paris");
        assert_eq!(hits[0].country, "France");
        let texas = p.search("paris texas", 5);
        assert_eq!(texas[0].region, "Texas");
        let zurich = p.search("zurich", 3);
        assert_eq!(zurich[0].town, "Zürich");
        assert!(p.search("   ", 5).is_empty());
        assert!(p.search("lisbon", 100).len() <= MAX_HITS);
    }

    #[test]
    fn search_ignores_accents_in_the_query_and_the_regions() {
        let p = places().unwrap();
        for (query, town) in [
            ("Zürich", "Zürich"),
            ("Düsseldorf", "Düsseldorf"),
            ("Kraków", "Kraków"),
            ("krakow", "Kraków"),
            ("São Paulo", "São Paulo"),
            ("SAO PAULO", "São Paulo"),
        ] {
            let hits = p.search(query, 3);
            assert_eq!(hits.first().map(|h| h.town.as_str()), Some(town), "{query}");
        }
        let ile = p.search("paris île", 3);
        assert_eq!(ile[0].town, "Paris");
        assert_eq!(ile[0].region, "Île-de-France");
        assert_eq!(p.search("paris ile", 3)[0].region, "Île-de-France");
        assert_eq!(fold("Ñandú Ærø"), "nandu ærø");
    }

    #[test]
    fn the_version_names_the_data_and_its_checksum() {
        let v = version().unwrap();
        assert!(v.starts_with("GeoNames "), "{v}");
        assert_eq!(v, version().unwrap());
        assert!(v.ends_with(&format!("{:08x}", crc32fast::hash(DATA))));
    }

    #[test]
    fn a_broken_file_is_refused() {
        assert!(Places::decode(b"nonsense").is_err());
        let mut raw = Vec::new();
        flate2::read::DeflateEncoder::new(&b"LPPLACE1\x05\0\0\0"[..], flate2::Compression::fast())
            .read_to_end(&mut raw)
            .unwrap();
        assert!(Places::decode(&raw).is_err());
    }
}
