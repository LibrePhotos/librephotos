use sha2::{Digest, Sha256};

use super::clip::EMBEDDING_DIM;
use super::download::hex;
use super::index::decode_wide;

pub const TAGS_TXT: &str = include_str!("../../../../backend/service/tags/tags.txt");

const THING_VECTORS: &[u8] = include_bytes!("../../data/thing-vectors.bin");
const KEY_LEN: usize = 32;

pub fn thing_vectors() -> Vec<Vec<f32>> {
    let (rows, _) = THING_VECTORS[KEY_LEN..].as_chunks::<{ EMBEDDING_DIM * 2 }>();
    rows.iter()
        .filter_map(|row| decode_wide(row))
        .map(|row| unit(&row))
        .collect()
}

pub const PROMPT_TEMPLATES: [&str; 8] = [
    "a photo of {tag}.",
    "a picture of {tag}.",
    "an image of {tag}.",
    "a close-up photo of {tag}.",
    "a cropped photo of {tag}.",
    "a good photo of {tag}.",
    "a bright photo of {tag}.",
    "a dark photo of {tag}.",
];
pub const QUERY_PROMPT: &str = "a photo of {query}.";
pub const DEFAULT_MIN_PROBABILITY: f32 = 0.005;
pub const DEFAULT_MAX_TAGS: usize = 5;
const OTHER_SECTION: &str = "other";
const OTHER_SECTION_MAX: usize = 2;
const OTHER_SECTION_MIN: f32 = 0.03;

#[derive(Debug, Clone, PartialEq)]
pub struct Section {
    pub name: String,
    pub max_tags: usize,
    pub min_probability: f32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Entry {
    pub name: String,
    pub prompts: Vec<String>,
    pub section: String,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct TagList {
    pub entries: Vec<Entry>,
    pub sections: Vec<Section>,
}

fn other(name: &str) -> Section {
    Section {
        name: name.to_string(),
        max_tags: OTHER_SECTION_MAX,
        min_probability: OTHER_SECTION_MIN,
    }
}

fn parse_section(line: &str) -> Result<Section, String> {
    let mut words = line[3..].split_whitespace();
    let name = words
        .next()
        .ok_or_else(|| format!("a section needs a name: {line:?}"))?;
    let mut section = other(name);
    for option in words {
        let (key, value) = option
            .split_once('=')
            .ok_or_else(|| format!("unknown section option {option:?} in {line:?}"))?;
        match key {
            "max" => {
                section.max_tags = value
                    .parse()
                    .map_err(|e| format!("bad section line {line:?}: {e}"))?
            }
            "min" => {
                section.min_probability = value
                    .parse()
                    .map_err(|e| format!("bad section line {line:?}: {e}"))?
            }
            _ => return Err(format!("unknown section option {option:?} in {line:?}")),
        }
    }
    Ok(section)
}

fn parse_entry(line: &str, section: &str) -> Result<Entry, String> {
    match line.split_once('=') {
        None => {
            let name = line.trim().to_string();
            let prompts = PROMPT_TEMPLATES
                .iter()
                .map(|t| t.replace("{tag}", &name))
                .collect();
            Ok(Entry {
                name,
                prompts,
                section: section.to_string(),
            })
        }
        Some((name, spelled)) => {
            let name = name.trim().to_string();
            let prompts: Vec<String> = spelled
                .split('|')
                .map(str::trim)
                .filter(|p| !p.is_empty())
                .map(str::to_string)
                .collect();
            if name.is_empty() || prompts.is_empty() {
                return Err(format!("a prompt line needs a name and a prompt: {line:?}"));
            }
            Ok(Entry {
                name,
                prompts,
                section: section.to_string(),
            })
        }
    }
}

pub fn parse(text: &str) -> Result<TagList, String> {
    let mut list = TagList {
        entries: Vec::new(),
        sections: vec![other(OTHER_SECTION)],
    };
    let mut current = OTHER_SECTION.to_string();
    for raw in text.lines() {
        let line = raw.trim();
        if line.starts_with("## ") {
            let section = parse_section(line)?;
            current = section.name.clone();
            match list.sections.iter_mut().find(|s| s.name == section.name) {
                Some(existing) => *existing = section,
                None => list.sections.push(section),
            }
        } else if !line.is_empty() && !line.starts_with('#') {
            list.entries.push(parse_entry(line, &current)?);
        }
    }
    Ok(list)
}

impl TagList {
    pub fn bundled() -> TagList {
        parse(TAGS_TXT).expect("tags.txt")
    }

    pub fn section(&self, name: &str) -> Section {
        self.sections
            .iter()
            .find(|s| s.name == name)
            .cloned()
            .unwrap_or_else(|| other(name))
    }

    pub fn prompt_hash(&self) -> String {
        let mut digest = Sha256::new();
        for entry in &self.entries {
            for prompt in &entry.prompts {
                digest.update(prompt.as_bytes());
                digest.update(b"\n");
            }
            digest.update(b"\x00");
        }
        hex(&digest.finalize())
    }

    pub fn things_version(&self) -> String {
        let mut digest = Sha256::new();
        digest.update(self.prompt_hash().as_bytes());
        for section in &self.sections {
            digest.update(
                format!(
                    "{}:{}:{}\n",
                    section.name, section.max_tags, section.min_probability
                )
                .as_bytes(),
            );
        }
        for entry in &self.entries {
            digest.update(format!("{}\t{}\n", entry.name, entry.section).as_bytes());
        }
        digest.update(format!("{DEFAULT_MIN_PROBABILITY}:{DEFAULT_MAX_TAGS}").as_bytes());
        hex(&digest.finalize())[..16].to_string()
    }

    pub fn things_for(&self, image: &[f32], things: &[Vec<f32>], logit_scale: f32) -> Vec<String> {
        let image = unit(image);
        let scores: Vec<f32> = things
            .iter()
            .map(|t| logit_scale * dot(&image, t))
            .collect();
        let probabilities = softmax(&scores);
        let mut order: Vec<usize> = (0..probabilities.len()).collect();
        order.sort_by(|&a, &b| {
            probabilities[b]
                .total_cmp(&probabilities[a])
                .then(b.cmp(&a))
        });
        let mut picked: Vec<String> = Vec::new();
        let mut per_section: Vec<(String, usize)> = Vec::new();
        for i in order {
            let probability = probabilities[i];
            if probability < DEFAULT_MIN_PROBABILITY || picked.len() >= DEFAULT_MAX_TAGS {
                break;
            }
            let entry = &self.entries[i];
            let section = self.section(&entry.section);
            let used = per_section
                .iter()
                .find(|(n, _)| *n == section.name)
                .map_or(0, |(_, c)| *c);
            if probability < section.min_probability || used >= section.max_tags {
                continue;
            }
            match per_section.iter_mut().find(|(n, _)| *n == section.name) {
                Some((_, c)) => *c += 1,
                None => per_section.push((section.name.clone(), 1)),
            }
            picked.push(entry.name.clone());
        }
        picked
    }
}

pub fn dot(a: &[f32], b: &[f32]) -> f32 {
    const LANES: usize = 16;
    let (wide_a, rest_a) = a.as_chunks::<LANES>();
    let (wide_b, rest_b) = b.as_chunks::<LANES>();
    let mut sums = [0f32; LANES];
    for (x, y) in wide_a.iter().zip(wide_b) {
        for i in 0..LANES {
            sums[i] += x[i] * y[i];
        }
    }
    let rest: f32 = rest_a.iter().zip(rest_b).map(|(x, y)| x * y).sum();
    sums.iter().sum::<f32>() + rest
}

pub fn norm(a: &[f32]) -> f32 {
    dot(a, a).sqrt()
}

pub fn unit(a: &[f32]) -> Vec<f32> {
    let n = norm(a).max(1e-8);
    a.iter().map(|v| v / n).collect()
}

fn softmax(scores: &[f32]) -> Vec<f32> {
    let max = scores.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    let exp: Vec<f32> = scores.iter().map(|s| (s - max).exp()).collect();
    let sum: f32 = exp.iter().sum();
    exp.iter().map(|e| e / sum).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn direction(values: &[f32]) -> Vec<f32> {
        let mut v = vec![0f32; 8];
        v[..values.len()].copy_from_slice(values);
        v
    }

    #[test]
    fn reads_the_servers_tag_file() {
        let list = TagList::bundled();
        assert!(list.entries.len() > 300);
        let receipt = list.entries.iter().find(|e| e.name == "receipt").unwrap();
        assert_eq!(receipt.section, "document");
        assert_eq!(receipt.prompts.len(), 3);
        let shirt = list.entries.iter().find(|e| e.name == "shirt").unwrap();
        assert_eq!(shirt.prompts[0], "a photo of shirt.");
        assert_eq!(shirt.prompts.len(), 8);
        let people = list.section("people");
        assert_eq!((people.max_tags, people.min_probability), (3, 0.005));
        assert_eq!(list.section("type").max_tags, 1);
        assert_eq!(list.things_version().len(), 16);
    }

    #[test]
    fn sections_and_prompts_parse_like_the_server() {
        let list = parse("beach\n## activity max=1 min=0.5\ndancing\n# a comment\n\nglasses = a person wearing glasses | eyeglasses on a table\n").unwrap();
        let names: Vec<_> = list
            .entries
            .iter()
            .map(|e| (e.name.as_str(), e.section.as_str()))
            .collect();
        assert_eq!(
            names,
            [
                ("beach", "other"),
                ("dancing", "activity"),
                ("glasses", "activity")
            ]
        );
        assert_eq!(
            list.entries[2].prompts,
            ["a person wearing glasses", "eyeglasses on a table"]
        );
        assert_eq!(list.section("activity").min_probability, 0.5);
        assert_eq!(list.section("other").max_tags, 2);
        assert!(parse("## x maxi=3").is_err());
        assert!(parse("= nothing").is_err());
    }

    #[test]
    fn the_hash_follows_order_and_prompt_not_just_the_count() {
        let hash = |text: &str| parse(text).unwrap().prompt_hash();
        assert_eq!(hash("a\nb"), hash("a\nb"));
        assert_ne!(hash("a\nb"), hash("b\na"));
        assert_ne!(hash("ab"), hash("a\nb"));
        assert_ne!(hash("a = x | y"), hash("a = x\na = y"));
        assert_eq!(hash("## x max=1 min=0.5\na"), hash("a"));
        let version = |text: &str| parse(text).unwrap().things_version();
        assert_ne!(
            version("## x max=1 min=0.5\na"),
            version("## x max=2 min=0.5\na")
        );
    }

    fn beach_dog_cat() -> (TagList, Vec<Vec<f32>>, Vec<f32>) {
        let list = parse("beach\ndog\ncat\n").unwrap();
        let things = vec![
            direction(&[1.0]),
            direction(&[0.0, 1.0]),
            direction(&[0.0, 0.0, 1.0]),
        ];
        let image = direction(&[9.0, 8.5, 0.0, 0.22]);
        (list, things, image)
    }

    #[test]
    fn cuts_on_probability_at_the_logit_scale_like_the_server() {
        let (mut list, things, image) = beach_dog_cat();
        list.sections[0].max_tags = 10;
        list.sections[0].min_probability = 0.0;
        assert_eq!(list.things_for(&image, &things, 100.0), ["beach", "dog"]);
        list.sections[0].min_probability = 0.02;
        assert_eq!(list.things_for(&image, &things, 100.0), ["beach"]);
        list.sections[0].min_probability = 0.2;
        assert_eq!(list.things_for(&image, &things, 10.0), ["beach", "dog"]);
    }

    #[test]
    fn a_section_caps_its_things_per_photo() {
        let list = parse("## pets max=1 min=0.001\nbeach\ndog\ncat\n").unwrap();
        let things = vec![
            direction(&[1.0]),
            direction(&[0.0, 1.0]),
            direction(&[0.0, 0.0, 1.0]),
        ];
        let image = direction(&[9.0, 8.9, 0.0, 0.22]);
        assert_eq!(list.things_for(&image, &things, 100.0), ["beach"]);
    }

    #[test]
    fn the_shipped_vectors_belong_to_the_tag_list_and_the_model() {
        use sha2::{Digest, Sha256};
        let manifest = crate::ml::manifest::Manifest::bundled();
        let pack = manifest.pack(crate::ml::SMART_SEARCH).unwrap();
        let list = TagList::bundled();
        let mut made_from: Vec<String> = ["textual.onnx", "tokenizer.json", "preprocess.json"]
            .iter()
            .map(|name| pack.file(name).unwrap().sha256.clone())
            .collect();
        made_from.push(list.prompt_hash());
        let key = Sha256::digest(made_from.join("\n").as_bytes());
        assert_eq!(
            &THING_VECTORS[..KEY_LEN],
            key.as_slice(),
            "tags.txt or the model changed: run apps/desktop/scripts/thing-vectors/generate.py"
        );
        let vectors = thing_vectors();
        assert_eq!(vectors.len(), list.entries.len());
        assert!(vectors.iter().all(|v| (norm(v) - 1.0).abs() < 1e-5));
    }

    #[test]
    fn the_shipped_vectors_name_their_own_thing() {
        let list = TagList::bundled();
        let vectors = thing_vectors();
        for name in ["dog", "beach", "sunset"] {
            let i = list.entries.iter().position(|e| e.name == name).unwrap();
            assert_eq!(list.things_for(&vectors[i], &vectors, 100.0)[0], name);
        }
    }
}
