use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use ort::environment::Environment;
use ort::session::Session;
use ort::session::builder::GraphOptimizationLevel;
use ort::value::TensorRef;

use super::clip::{EMBEDDING_DIM, Preprocess};
use super::tags::{self, TagList};
use super::tokenize::ClipTokenizer;
use crate::texts::tr;

const IMAGE_BATCH: usize = 16;
const TEXT_BATCH: usize = 64;
const TAG_CACHE: &str = "thing_embeddings.f32";
const TAG_CACHE_HASH: &str = "thing_embeddings.sha256";

static ENVIRONMENT: Mutex<Option<Environment>> = Mutex::new(None);

fn load_error(e: impl std::fmt::Display) -> String {
    format!(
        "{}: {e}",
        tr(
            "ONNX Runtime could not be loaded (on Windows it needs the Microsoft Visual C++ Redistributable)",
            "ONNX Runtime ließ sich nicht laden (unter Windows braucht es das Microsoft Visual C++ Redistributable)"
        )
    )
}

#[cfg(windows)]
fn build_environment(runtime: Option<&super::RuntimeFile>) -> Result<Environment, String> {
    let file = runtime.ok_or_else(|| load_error("onnxruntime.dll is missing"))?;
    let digest = super::download::sha256_file(&file.path).map_err(load_error)?;
    if digest != file.sha256 {
        return Err(load_error("onnxruntime.dll does not match its checksum"));
    }
    ort::init_from(&file.path)
        .map_err(load_error)?
        .with_name("librephotos-viewer")
        .with_telemetry(false)
        .build()
        .map_err(load_error)
}

#[cfg(not(windows))]
fn build_environment(_runtime: Option<&super::RuntimeFile>) -> Result<Environment, String> {
    ort::init()
        .with_name("librephotos-viewer")
        .with_telemetry(false)
        .build()
        .map_err(load_error)
}

pub fn environment(runtime: Option<&super::RuntimeFile>) -> Result<Environment, String> {
    let mut slot = ENVIRONMENT.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(env) = slot.as_ref() {
        return Ok(env.clone());
    }
    let env = build_environment(runtime)?;
    *slot = Some(env.clone());
    Ok(env)
}

pub fn runtime_loaded() -> bool {
    ENVIRONMENT
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .is_some()
}

fn threads() -> usize {
    std::thread::available_parallelism().map_or(2, |n| (n.get() / 2).clamp(1, 8))
}

fn open_session(env: &Environment, path: &Path) -> Result<Session, String> {
    let fail = |e: ort::Error| format!("{}: {e}", path.display());
    Session::builder(env)
        .map_err(fail)?
        .with_optimization_level(GraphOptimizationLevel::Level3)
        .map_err(|e| fail(e.into()))?
        .with_intra_threads(threads())
        .map_err(|e| fail(e.into()))?
        .with_inter_threads(1)
        .map_err(|e| fail(e.into()))?
        .commit_from_file(path)
        .map_err(fail)
}

struct Loaded<T> {
    value: T,
    used: Instant,
}

struct Text {
    session: Session,
    tokenizer: ClipTokenizer,
}

pub struct Things {
    pub list: TagList,
    pub embeddings: Vec<Vec<f32>>,
    pub version: String,
}

pub struct Clip {
    dir: PathBuf,
    runtime: Option<super::RuntimeFile>,
    preprocess: Mutex<Option<Preprocess>>,
    visual: Mutex<Option<Loaded<Session>>>,
    text: Mutex<Option<Loaded<Text>>>,
    things: Mutex<Option<std::sync::Arc<Things>>>,
}

fn rows(raw: &[f32], count: usize) -> Result<Vec<Vec<f32>>, String> {
    if raw.len() != count * EMBEDDING_DIM {
        return Err(format!(
            "the model answered {} values for {count} inputs",
            raw.len()
        ));
    }
    Ok(raw
        .as_chunks::<EMBEDDING_DIM>()
        .0
        .iter()
        .map(|row| row.to_vec())
        .collect())
}

impl Clip {
    pub fn new(dir: PathBuf, runtime: Option<super::RuntimeFile>) -> Clip {
        Clip {
            dir,
            runtime,
            preprocess: Mutex::new(None),
            visual: Mutex::new(None),
            text: Mutex::new(None),
            things: Mutex::new(None),
        }
    }

    pub fn preprocess(&self) -> Result<Preprocess, String> {
        let mut slot = self.preprocess.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(p) = slot.as_ref() {
            return Ok(p.clone());
        }
        let text =
            fs::read_to_string(self.dir.join("preprocess.json")).map_err(|e| e.to_string())?;
        let p = Preprocess::parse(&text)?;
        *slot = Some(p.clone());
        Ok(p)
    }

    fn env(&self) -> Result<Environment, String> {
        environment(self.runtime.as_ref())
    }

    pub fn embed_images(&self, inputs: &[Vec<f32>]) -> Result<Vec<Vec<f32>>, String> {
        let size = self.preprocess()?.size as usize;
        let mut slot = self.visual.lock().unwrap_or_else(|e| e.into_inner());
        if slot.is_none() {
            let session = open_session(&self.env()?, &self.dir.join("visual.onnx"))?;
            *slot = Some(Loaded {
                value: session,
                used: Instant::now(),
            });
        }
        let loaded = slot.as_mut().ok_or("no image model")?;
        loaded.used = Instant::now();
        let mut out = Vec::with_capacity(inputs.len());
        for batch in inputs.chunks(IMAGE_BATCH) {
            let flat: Vec<f32> = batch.concat();
            let shape = [batch.len(), 3, size, size];
            let input =
                TensorRef::from_array_view((shape, &flat[..])).map_err(|e| e.to_string())?;
            let result = loaded
                .value
                .run(ort::inputs![input])
                .map_err(|e| e.to_string())?;
            let (_, raw) = result[0]
                .try_extract_tensor::<f32>()
                .map_err(|e| e.to_string())?;
            out.extend(rows(raw, batch.len())?);
        }
        Ok(out)
    }

    fn with_text<T>(&self, f: impl FnOnce(&mut Text) -> Result<T, String>) -> Result<T, String> {
        let mut slot = self.text.lock().unwrap_or_else(|e| e.into_inner());
        if slot.is_none() {
            let session = open_session(&self.env()?, &self.dir.join("textual.onnx"))?;
            let json =
                fs::read_to_string(self.dir.join("tokenizer.json")).map_err(|e| e.to_string())?;
            let tokenizer = ClipTokenizer::parse(&json)?;
            *slot = Some(Loaded {
                value: Text { session, tokenizer },
                used: Instant::now(),
            });
        }
        let loaded = slot.as_mut().ok_or("no text model")?;
        loaded.used = Instant::now();
        f(&mut loaded.value)
    }

    pub fn embed_texts(&self, texts: &[&str]) -> Result<Vec<Vec<f32>>, String> {
        let context = self.preprocess()?.context_length;
        self.with_text(|text| {
            let mut ids = Vec::with_capacity(texts.len() * context);
            for t in texts {
                ids.extend(text.tokenizer.lay_out(t, context));
            }
            let shape = [texts.len(), context];
            let input = TensorRef::from_array_view((shape, &ids[..])).map_err(|e| e.to_string())?;
            let result = text
                .session
                .run(ort::inputs![input])
                .map_err(|e| e.to_string())?;
            let (_, raw) = result[0]
                .try_extract_tensor::<f32>()
                .map_err(|e| e.to_string())?;
            rows(raw, texts.len())
        })
    }

    pub fn embed_query(&self, query: &str) -> Result<Vec<f32>, String> {
        let prompt = tags::QUERY_PROMPT.replace("{query}", query);
        let both = self.embed_texts(&[query, &prompt])?;
        let sum: Vec<f32> = tags::unit(&both[0])
            .iter()
            .zip(tags::unit(&both[1]))
            .map(|(a, b)| a + b)
            .collect();
        Ok(tags::unit(&sum))
    }

    pub fn things(&self) -> Result<std::sync::Arc<Things>, String> {
        if let Some(t) = self
            .things
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .as_ref()
        {
            return Ok(t.clone());
        }
        let list = TagList::bundled();
        let hash = list.prompt_hash();
        let embeddings = match self.cached_things(&list, &hash) {
            Some(e) => e,
            None => self.build_things(&list, &hash)?,
        };
        let things = std::sync::Arc::new(Things {
            version: list.things_version(),
            list,
            embeddings,
        });
        *self.things.lock().unwrap_or_else(|e| e.into_inner()) = Some(things.clone());
        Ok(things)
    }

    fn cached_things(&self, list: &TagList, hash: &str) -> Option<Vec<Vec<f32>>> {
        let saved = fs::read_to_string(self.dir.join(TAG_CACHE_HASH)).ok()?;
        if saved.trim() != hash {
            return None;
        }
        let bytes = fs::read(self.dir.join(TAG_CACHE)).ok()?;
        let floats: Vec<f32> = bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect();
        (floats.len() == list.entries.len() * EMBEDDING_DIM).then(|| {
            floats
                .as_chunks::<EMBEDDING_DIM>()
                .0
                .iter()
                .map(|row| row.to_vec())
                .collect()
        })
    }

    fn build_things(&self, list: &TagList, hash: &str) -> Result<Vec<Vec<f32>>, String> {
        let prompts = list.prompts();
        let mut prompt_rows = Vec::with_capacity(prompts.len());
        for batch in prompts.chunks(TEXT_BATCH) {
            prompt_rows.extend(self.embed_texts(batch)?.iter().map(|r| tags::unit(r)));
        }
        let things = list.thing_embeddings(&prompt_rows);
        let bytes: Vec<u8> = things
            .iter()
            .flatten()
            .flat_map(|v| v.to_le_bytes())
            .collect();
        let _ = fs::remove_file(self.dir.join(TAG_CACHE_HASH));
        let staged = self.dir.join(format!("{TAG_CACHE}.tmp"));
        fs::write(&staged, bytes).map_err(|e| e.to_string())?;
        fs::rename(&staged, self.dir.join(TAG_CACHE)).map_err(|e| e.to_string())?;
        fs::write(self.dir.join(TAG_CACHE_HASH), hash).map_err(|e| e.to_string())?;
        Ok(things)
    }

    pub fn unload(&self) {
        *self.visual.lock().unwrap_or_else(|e| e.into_inner()) = None;
        *self.text.lock().unwrap_or_else(|e| e.into_inner()) = None;
        *self.things.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }

    pub fn unload_idle(&self, after: Duration) {
        let idle = |used: Instant| used.elapsed() > after;
        if let Ok(mut slot) = self.visual.try_lock()
            && slot.as_ref().is_some_and(|l| idle(l.used))
        {
            *slot = None;
        }
        if let Ok(mut slot) = self.text.try_lock()
            && slot.as_ref().is_some_and(|l| idle(l.used))
        {
            *slot = None;
        }
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn the_linked_runtime_starts() {
        let env = environment(None).unwrap();
        Session::builder(&env).unwrap();
    }
}
