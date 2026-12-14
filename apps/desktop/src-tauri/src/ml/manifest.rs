use serde::{Deserialize, Serialize};

pub const BUNDLED: &str = include_str!("../../data/model-packs.json");

#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Compression {
    None,
    Deflate,
}

#[derive(Deserialize, Serialize, Debug, Clone, Copy, PartialEq, Eq)]
pub struct ByteRange {
    pub offset: u64,
    pub length: u64,
}

#[derive(Deserialize, Serialize, Debug, Clone, PartialEq, Eq)]
pub struct FileSpec {
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub range: Option<ByteRange>,
    #[serde(default = "no_compression")]
    pub compression: Compression,
    pub size: u64,
    pub sha256: String,
}

fn no_compression() -> Compression {
    Compression::None
}

impl FileSpec {
    pub fn download_len(&self) -> u64 {
        self.range.map_or(self.size, |r| r.length)
    }
}

#[derive(Deserialize, Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Pack {
    pub id: String,
    pub title: String,
    pub licence: String,
    pub source: String,
    #[serde(default)]
    pub platforms: Option<Vec<String>>,
    #[serde(default)]
    pub requires: Vec<String>,
    #[serde(default)]
    pub settings: serde_json::Map<String, serde_json::Value>,
    pub files: Vec<FileSpec>,
}

#[derive(Deserialize, Debug, Clone, PartialEq)]
pub struct Manifest {
    pub packs: Vec<Pack>,
}

pub fn platform() -> String {
    format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH)
}

impl Pack {
    pub fn runs_on(&self, platform: &str) -> bool {
        self.platforms
            .as_ref()
            .is_none_or(|p| p.iter().any(|x| x == platform))
    }

    pub fn file(&self, name: &str) -> Option<&FileSpec> {
        self.files.iter().find(|f| f.name == name)
    }

    pub fn setting_f64(&self, key: &str) -> Option<f64> {
        self.settings.get(key).and_then(serde_json::Value::as_f64)
    }

    pub fn setting_str(&self, key: &str) -> Option<&str> {
        self.settings.get(key).and_then(serde_json::Value::as_str)
    }
}

impl Manifest {
    pub fn parse(text: &str) -> Result<Manifest, String> {
        let manifest: Manifest = serde_json::from_str(text).map_err(|e| e.to_string())?;
        manifest.check()?;
        Ok(manifest)
    }

    pub fn bundled() -> Manifest {
        Manifest::parse(BUNDLED).expect("bundled model-packs.json")
    }

    fn check(&self) -> Result<(), String> {
        for pack in &self.packs {
            if !valid_name(&pack.id) {
                return Err(format!("pack id {:?} is not a plain name", pack.id));
            }
            for file in &pack.files {
                if !valid_name(&file.name) {
                    return Err(format!("file name {:?} is not a plain name", file.name));
                }
                if file.sha256.len() != 64 || !file.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
                    return Err(format!("{}: sha256 is not 64 hex digits", file.name));
                }
                if !file.url.starts_with("https://") {
                    return Err(format!("{}: only https downloads", file.name));
                }
                if file.compression == Compression::Deflate && file.range.is_none() {
                    return Err(format!(
                        "{}: a compressed member needs its byte range",
                        file.name
                    ));
                }
            }
            for required in &pack.requires {
                if !self.packs.iter().any(|p| &p.id == required) {
                    return Err(format!("{} requires unknown pack {required}", pack.id));
                }
            }
        }
        Ok(())
    }

    pub fn pack(&self, id: &str) -> Option<&Pack> {
        self.packs.iter().find(|p| p.id == id)
    }

    pub fn closure(&self, id: &str, platform: &str) -> Vec<&Pack> {
        let mut out: Vec<&Pack> = Vec::new();
        let mut stack = vec![id.to_string()];
        while let Some(next) = stack.pop() {
            let Some(pack) = self.pack(&next) else {
                continue;
            };
            if !pack.runs_on(platform) || out.iter().any(|p| p.id == pack.id) {
                continue;
            }
            stack.extend(pack.requires.iter().cloned());
            out.push(pack);
        }
        out.reverse();
        out
    }

    pub fn download_size(&self, id: &str, platform: &str) -> u64 {
        self.closure(id, platform)
            .iter()
            .flat_map(|p| p.files.iter())
            .map(FileSpec::download_len)
            .sum()
    }
}

pub fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && !name.starts_with('.')
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundled_manifest_is_valid() {
        let m = Manifest::bundled();
        let smart = m.pack("smart-search").unwrap();
        assert_eq!(smart.setting_str("model"), Some("openclip_vitb32"));
        assert_eq!(smart.setting_f64("searchFloor"), Some(0.15));
        assert_eq!(smart.setting_f64("similarThreshold"), Some(138.9));
        assert_eq!(smart.setting_f64("fusionK"), Some(60.0));
        for name in [
            "visual.onnx",
            "textual.onnx",
            "tokenizer.json",
            "preprocess.json",
        ] {
            assert!(smart.file(name).is_some(), "{name}");
        }
        assert!(smart.files.iter().all(|f| {
            f.url
                .contains("/resolve/01d35e28939d1d2b1de9d431754d13660b976bbc/")
        }));
    }

    #[test]
    fn the_runtime_comes_along_only_where_it_is_downloaded() {
        let m = Manifest::bundled();
        let ids = |p: &str| {
            m.closure("smart-search", p)
                .iter()
                .map(|p| p.id.clone())
                .collect::<Vec<_>>()
        };
        assert_eq!(ids("windows-x86_64"), ["onnxruntime", "smart-search"]);
        assert_eq!(ids("linux-x86_64"), ["onnxruntime-linux", "smart-search"]);
        assert_eq!(ids("macos-aarch64"), ["smart-search"]);
        assert_eq!(
            m.download_size("smart-search", "macos-aarch64"),
            608_351_196
        );
        assert_eq!(
            m.download_size("smart-search", "windows-x86_64"),
            608_351_196 + 7_019_906 + 637 + 31_390
        );
        assert_eq!(
            m.download_size("smart-search", "linux-x86_64"),
            608_351_196 + 13_161_265 + 637 + 32_228
        );
    }

    #[test]
    fn refuses_names_that_leave_the_folder() {
        for bad in ["", "..", "../x", "a/b", "a\\b", ".hidden", "c:x"] {
            assert!(!valid_name(bad), "{bad}");
        }
        assert!(valid_name("visual.onnx"));
        let text = BUNDLED.replace("\"visual.onnx\"", "\"../visual.onnx\"");
        assert!(Manifest::parse(&text).is_err());
    }

    #[test]
    fn a_compressed_member_needs_a_range_and_a_pin() {
        let text = r#"{"packs":[{"id":"a","title":"t","licence":"MIT","source":"s","files":[
            {"name":"x","url":"https://e/x.zip","compression":"deflate","size":1,"sha256":"00"}]}]}"#;
        assert!(Manifest::parse(text).is_err());
        let http = BUNDLED.replace("https://huggingface.co", "http://huggingface.co");
        assert!(Manifest::parse(&http).is_err());
    }
}
