pub mod clip;
pub mod download;
pub mod failures;
pub mod index;
pub mod manifest;
#[cfg(ml_runtime)]
pub mod model;
pub mod ocr;
pub mod tags;
pub mod tokenize;

use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{Manager as _, State};

use crate::localdb::LocalDb;
use crate::texts::tr;
use download::{Manager, Opened, PackStatus, Source, Wanted};
use failures::Failures;
#[cfg(any(ml_runtime, test))]
use failures::Trouble;
use manifest::Manifest;

pub const SMART_SEARCH: &str = "smart-search";
pub const TEXT_IN_PICTURES: &str = "text-in-pictures";
pub const RUNTIME_PACK: &str = if cfg!(windows) {
    "onnxruntime"
} else {
    "onnxruntime-linux"
};
pub const RUNTIME_FILE: &str = if cfg!(windows) {
    "onnxruntime.dll"
} else {
    "libonnxruntime.so"
};
const DECODE_THREADS: usize = 4;
const IDLE_UNLOAD: Duration = Duration::from_secs(300);
const PROBE_BYTES: usize = 64 * 1024;
const CANCEL_POLL: Duration = Duration::from_millis(100);

pub fn runtime_available() -> bool {
    cfg!(any(ml_runtime, test))
}

#[derive(Debug, Clone)]
pub struct RuntimeFile {
    pub path: PathBuf,
    pub sha256: String,
}

pub struct Http;

fn unless_cancelled<T>(cancel: &AtomicBool, work: impl Future<Output = T>) -> Option<T> {
    let cancelled = async {
        while !cancel.load(Ordering::Relaxed) {
            tokio::time::sleep(CANCEL_POLL).await;
        }
    };
    tauri::async_runtime::block_on(async {
        tokio::select! {
            done = work => Some(done),
            () = cancelled => None,
        }
    })
}

struct Body {
    response: reqwest::Response,
    cancel: Arc<AtomicBool>,
    pending: Vec<u8>,
    at: usize,
}

impl Read for Body {
    fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
        if self.at >= self.pending.len() {
            let next = unless_cancelled(&self.cancel, self.response.chunk())
                .ok_or_else(|| std::io::Error::other("cancelled"))?
                .map_err(std::io::Error::other)?;
            match next {
                Some(bytes) => {
                    self.pending = bytes.to_vec();
                    self.at = 0;
                }
                None => return Ok(0),
            }
        }
        let n = out.len().min(self.pending.len() - self.at);
        out[..n].copy_from_slice(&self.pending[self.at..self.at + n]);
        self.at += n;
        Ok(n)
    }
}

fn http_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(20))
            .read_timeout(Duration::from_secs(60))
            .https_only(true)
            .user_agent(concat!("LibrePhotos-Viewer/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("HTTP client")
    })
}

fn answered_from(
    status: reqwest::StatusCode,
    content_range: Option<&str>,
    length: Option<u64>,
    want: &Wanted,
) -> Result<u64, String> {
    let continues = content_range.is_some_and(|r| r.starts_with(&format!("bytes {}-", want.from)));
    if status == reqwest::StatusCode::PARTIAL_CONTENT && continues {
        return Ok(want.from);
    }
    if status == reqwest::StatusCode::OK && want.whole.is_some() && length == want.whole {
        return Ok(0);
    }
    Err(format!(
        "{} {status}",
        tr(
            "the download server answered",
            "der Download-Server antwortete",
            "le serveur de téléchargement a répondu"
        )
    ))
}

impl Source for Http {
    fn open(&self, want: &Wanted, cancel: &Arc<AtomicBool>) -> Result<Opened, String> {
        let url = want.url;
        let range = format!("bytes={}-{}", want.from, want.from + want.len.max(1) - 1);
        let response = unless_cancelled(cancel, async {
            http_client()
                .get(url)
                .header(reqwest::header::RANGE, range)
                .send()
                .await
        })
        .ok_or("cancelled")?
        .map_err(|e| {
            format!(
                "{}: {e}",
                tr(
                    "the download could not start",
                    "der Download konnte nicht starten",
                    "le téléchargement n’a pas pu démarrer"
                )
            )
        })?;
        let content_range = response
            .headers()
            .get(reqwest::header::CONTENT_RANGE)
            .and_then(|v| v.to_str().ok());
        let from = answered_from(
            response.status(),
            content_range,
            response.content_length(),
            want,
        )?;
        let body = Box::new(Body {
            response,
            cancel: cancel.clone(),
            pending: Vec::new(),
            at: 0,
        });
        Ok(Opened { from, body })
    }
}

pub struct Ml {
    packs: Arc<Manager>,
    #[cfg(ml_runtime)]
    clip: Arc<model::Clip>,
    #[cfg(ml_runtime)]
    reader: ocr::model::Reader,
    #[cfg(ml_runtime)]
    smart_failures: Failures,
    text_failures: Failures,
    index: index::Cache,
    gate: Gate,
    text_gate: Gate,
}

struct Gate {
    working: std::sync::Mutex<()>,
    stopping: AtomicUsize,
    turned_off: fn() -> &'static str,
}

impl Gate {
    fn new(turned_off: fn() -> &'static str) -> Gate {
        Gate {
            working: std::sync::Mutex::default(),
            stopping: AtomicUsize::new(0),
            turned_off,
        }
    }

    fn stopped(&self) -> bool {
        self.stopping.load(Ordering::SeqCst) > 0
    }

    fn work<T>(&self, f: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
        let _working = self.working.lock().unwrap_or_else(|e| e.into_inner());
        if self.stopped() {
            return Err((self.turned_off)().into());
        }
        f()
    }

    fn stop<T>(&self, f: impl FnOnce() -> T) -> T {
        self.stopping.fetch_add(1, Ordering::SeqCst);
        let working = self.working.lock().unwrap_or_else(|e| e.into_inner());
        self.stopping.fetch_sub(1, Ordering::SeqCst);
        let out = f();
        drop(working);
        out
    }
}

fn smart_search_off() -> &'static str {
    tr(
        "Smart search was turned off",
        "Die intelligente Suche wurde ausgeschaltet",
        "La recherche intelligente a été désactivée",
    )
}

fn emit_status(status: PackStatus) {
    crate::commands::emit_event("ml://pack", status);
}

pub fn open() -> Arc<Ml> {
    let root = crate::appdirs::data_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("models");
    let manifest = Manifest::bundled();
    let platform = manifest::platform();
    let runtime = manifest
        .pack(RUNTIME_PACK)
        .filter(|p| p.runs_on(&platform))
        .and_then(|p| p.file(RUNTIME_FILE))
        .map(|f| RuntimeFile {
            path: root.join(RUNTIME_PACK).join(&f.name),
            sha256: f.sha256.clone(),
        });
    let packs = Manager::new(
        root.clone(),
        platform,
        manifest,
        Arc::new(Http),
        Arc::new(emit_status),
    );
    #[cfg(ml_runtime)]
    let clip = Arc::new(model::Clip::new(packs.dir(SMART_SEARCH), runtime.clone()));
    #[cfg(ml_runtime)]
    let reader = ocr::model::Reader::new(
        packs.dir(TEXT_IN_PICTURES),
        runtime,
        ocr::Rules::of(packs.manifest().pack(TEXT_IN_PICTURES)),
    );
    #[cfg(not(ml_runtime))]
    let _ = runtime;
    let ml = Arc::new(Ml {
        packs,
        #[cfg(ml_runtime)]
        clip,
        #[cfg(ml_runtime)]
        reader,
        #[cfg(ml_runtime)]
        smart_failures: Failures::default(),
        text_failures: Failures::default(),
        index: index::Cache::default(),
        gate: Gate::new(smart_search_off),
        text_gate: Gate::new(ocr::turned_off),
    });
    let idle = ml.clone();
    let _ = std::thread::Builder::new()
        .name("lpview-ml-idle".into())
        .spawn(move || {
            loop {
                std::thread::sleep(Duration::from_secs(60));
                idle.index.unload_idle(IDLE_UNLOAD);
                #[cfg(ml_runtime)]
                {
                    idle.clip.unload_idle(IDLE_UNLOAD);
                    idle.reader.unload_idle(IDLE_UNLOAD);
                }
            }
        });
    ml
}

impl Ml {
    fn smart(&self) -> &manifest::Pack {
        self.packs
            .manifest()
            .pack(SMART_SEARCH)
            .expect("smart-search pack")
    }

    fn model_name(&self) -> String {
        self.smart()
            .setting_str("model")
            .unwrap_or("openclip_vitb32")
            .to_string()
    }

    fn setting(&self, key: &str, fallback: f64) -> f64 {
        self.smart().setting_f64(key).unwrap_or(fallback)
    }

    fn ready(&self) -> Result<(), String> {
        if self.packs.is_ready(SMART_SEARCH) && runtime_available() {
            Ok(())
        } else {
            Err(tr(
                "Smart search is not ready yet",
                "Die intelligente Suche ist noch nicht bereit",
                "La recherche intelligente n’est pas encore prête",
            )
            .into())
        }
    }

    fn still_loaded(&self, pack: &str) -> bool {
        #[cfg(ml_runtime)]
        {
            pack == RUNTIME_PACK && model::runtime_loaded()
        }
        #[cfg(not(ml_runtime))]
        {
            let _ = pack;
            false
        }
    }

    fn release(&self) {
        self.index.clear();
        #[cfg(ml_runtime)]
        self.clip.unload();
    }

    fn release_reader(&self) {
        #[cfg(ml_runtime)]
        self.reader.unload();
    }

    fn remove(&self, id: &str) -> Result<(), String> {
        let delete = || self.packs.remove(id, &|pack| self.still_loaded(pack));
        match id {
            SMART_SEARCH => self.gate.stop(|| {
                self.release();
                delete()
            }),
            TEXT_IN_PICTURES => self.text_gate.stop(|| {
                self.release_reader();
                delete()
            }),
            _ => Err(format!("{id} is not a pack that can be removed")),
        }
    }
}

struct StoredRows<'a> {
    db: &'a LocalDb,
    model: String,
}

impl index::Rows for StoredRows<'_> {
    fn generation(&self) -> u64 {
        self.db.generation(index::TABLE)
    }

    fn last_seq(&self) -> Result<i64, String> {
        self.db.read(index::last_seq)
    }

    fn count(&self) -> Result<usize, String> {
        self.db.read(index::count)
    }

    fn between(&self, after: i64, upto: i64, limit: usize) -> Result<Vec<index::Row>, String> {
        self.db
            .read(|conn| index::between(conn, &self.model, after, upto, limit))
    }
}

pub struct Things {
    pub list: tags::TagList,
    pub vectors: Vec<Vec<f32>>,
    pub version: String,
}

pub fn things() -> &'static Things {
    static THINGS: OnceLock<Things> = OnceLock::new();
    THINGS.get_or_init(|| {
        let list = tags::TagList::bundled();
        Things {
            version: list.things_version(),
            vectors: tags::thing_vectors(),
            list,
        }
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartInfo {
    model: String,
    things_version: String,
}

#[derive(Deserialize, Debug, Clone)]
pub struct EmbedItem {
    pub id: String,
    pub path: String,
    #[serde(default)]
    pub embedding: Option<String>,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Done,
    Failed,
    Retry,
}

#[derive(Serialize, Debug, Clone)]
pub struct EmbedResult {
    pub id: String,
    pub outcome: Outcome,
    pub embedding: Option<String>,
    pub things: Vec<String>,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EmbedReply {
    pub on_battery: bool,
    pub results: Vec<EmbedResult>,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Scored {
    pub id: String,
    pub score: f32,
}

fn scored(list: Vec<(String, f32)>) -> Vec<Scored> {
    list.into_iter()
        .map(|(id, score)| Scored { id, score })
        .collect()
}

#[tauri::command]
pub fn ml_pack_status(ml: State<'_, Arc<Ml>>, id: String) -> Option<PackStatus> {
    ml.packs.status(&id)
}

#[tauri::command]
pub async fn ml_pack_install(ml: State<'_, Arc<Ml>>, id: String) -> Result<PackStatus, String> {
    let ml = ml.inner().clone();
    crate::blocking(move || ml.packs.install(&id)).await
}

#[tauri::command]
pub fn ml_pack_cancel(ml: State<'_, Arc<Ml>>, id: String) -> bool {
    ml.packs.cancel(&id)
}

#[tauri::command]
pub async fn ml_pack_remove(ml: State<'_, Arc<Ml>>, id: String) -> Result<(), String> {
    let ml = ml.inner().clone();
    crate::blocking(move || ml.remove(&id)).await
}

#[tauri::command]
pub async fn smart_release(ml: State<'_, Arc<Ml>>) -> Result<(), String> {
    let ml = ml.inner().clone();
    crate::blocking(move || {
        ml.gate.stop(|| ml.release());
        Ok(())
    })
    .await
}

#[tauri::command]
pub fn smart_info(ml: State<'_, Arc<Ml>>) -> SmartInfo {
    SmartInfo {
        model: ml.model_name(),
        things_version: things().version.clone(),
    }
}

fn readable(path: &Path) -> bool {
    let probe = || -> std::io::Result<()> {
        let mut file = std::fs::File::open(path)?;
        let mut head = Vec::new();
        Read::by_ref(&mut file)
            .take(PROBE_BYTES as u64)
            .read_to_end(&mut head)?;
        let len = file.metadata()?.len();
        file.seek(SeekFrom::Start(len.saturating_sub(PROBE_BYTES as u64)))?;
        file.read_to_end(&mut head)?;
        Ok(())
    };
    probe().is_ok()
}

type Decode<'a, T> = &'a (dyn Fn(&Path) -> Result<T, String> + Sync);

fn look_at<T>(path: &Path, decode: Decode<'_, T>) -> Result<T, Outcome> {
    let decoded = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| decode(path).ok()));
    decoded.ok().flatten().ok_or_else(|| {
        if readable(path) {
            Outcome::Failed
        } else {
            Outcome::Retry
        }
    })
}

fn look_at_all<T: Send>(
    paths: &[String],
    threads: usize,
    decode: Decode<'_, T>,
) -> Vec<Result<T, Outcome>> {
    let slots: Vec<std::sync::Mutex<Result<T, Outcome>>> = paths
        .iter()
        .map(|_| std::sync::Mutex::new(Err(Outcome::Retry)))
        .collect();
    let next = AtomicUsize::new(0);
    std::thread::scope(|s| {
        for _ in 0..threads.min(paths.len()) {
            s.spawn(|| {
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    let Some(path) = paths.get(i) else { break };
                    let looked = look_at(Path::new(path), decode);
                    *slots[i].lock().unwrap_or_else(|e| e.into_inner()) = looked;
                }
            });
        }
    });
    slots
        .into_iter()
        .map(|s| s.into_inner().unwrap_or_else(|e| e.into_inner()))
        .collect()
}

#[cfg(windows)]
fn on_battery() -> bool {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut status) }.is_ok() && status.ACLineStatus == 0
}

#[cfg(not(windows))]
fn on_battery() -> bool {
    false
}

fn stored(item: &EmbedItem) -> Option<Vec<f32>> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(item.embedding.as_ref()?)
        .ok()?;
    index::decode_wide(&bytes)
}

#[cfg(any(ml_runtime, test))]
pub type Embedded = Result<Vec<Vec<f32>>, Trouble>;

#[cfg(any(ml_runtime, test))]
fn embed_pictures(
    inputs: &[Vec<f32>],
    paths: &[&str],
    failures: &Failures,
    embed: &dyn Fn(&[Vec<f32>]) -> Embedded,
) -> Result<Vec<Result<Vec<f32>, Outcome>>, String> {
    let failed = |trouble| match trouble {
        Trouble::Stopped => Err(smart_search_off().to_string()),
        Trouble::Model(e) => Err(e),
        Trouble::Picture(e) => Ok(e),
    };
    match embed(inputs) {
        Ok(rows) => {
            paths.iter().for_each(|path| failures.worked(path));
            return Ok(rows.into_iter().map(Ok).collect());
        }
        Err(trouble) => failed(trouble)?,
    };
    inputs
        .iter()
        .zip(paths)
        .map(|(input, path)| match embed(std::slice::from_ref(input)) {
            Ok(rows) => {
                failures.worked(path);
                Ok(rows.into_iter().next().ok_or(Outcome::Failed))
            }
            Err(trouble) => Ok(Err(failures.outcome(path, failed(trouble)?)?)),
        })
        .collect()
}

#[cfg(ml_runtime)]
fn embed(ml: &Ml, items: Vec<EmbedItem>) -> Result<EmbedReply, String> {
    use base64::Engine;
    ml.ready()?;
    let preprocess = ml.clip.preprocess()?;
    let things = things();
    let mut rows: Vec<Option<Vec<f32>>> = items.iter().map(stored).collect();
    let fresh: Vec<usize> = (0..items.len()).filter(|&i| rows[i].is_none()).collect();
    let paths: Vec<String> = fresh.iter().map(|&i| items[i].path.clone()).collect();
    let edge = ml.setting("imageEdge", 1080.0) as u32;
    let on_battery = on_battery();
    let threads = if on_battery { 1 } else { DECODE_THREADS };
    let decode =
        |path: &Path| crate::decode::pixels(path, edge).and_then(|p| clip::prepare(p, &preprocess));
    let mut outcomes = vec![Outcome::Done; items.len()];
    let mut inputs = Vec::new();
    let mut slots = Vec::new();
    for (slot, looked) in fresh.iter().zip(look_at_all(&paths, threads, &decode)) {
        match looked {
            Ok(input) => {
                slots.push(*slot);
                inputs.push(input);
            }
            Err(outcome) => outcomes[*slot] = outcome,
        }
    }
    if !inputs.is_empty() {
        let paths: Vec<&str> = slots.iter().map(|&i| items[i].path.as_str()).collect();
        let embedded = embed_pictures(&inputs, &paths, &ml.smart_failures, &|inputs| {
            ml.clip.embed_images(inputs)
        })?;
        for (slot, row) in slots.into_iter().zip(embedded) {
            match row {
                Ok(row) => rows[slot] = Some(row),
                Err(outcome) => outcomes[slot] = outcome,
            }
        }
    }
    let results = items
        .iter()
        .zip(rows)
        .enumerate()
        .map(|(i, (item, row))| EmbedResult {
            id: item.id.clone(),
            outcome: outcomes[i],
            things: row.as_ref().map_or_else(Vec::new, |row| {
                things
                    .list
                    .things_for(row, &things.vectors, preprocess.logit_scale)
            }),
            embedding: row
                .filter(|_| fresh.contains(&i))
                .map(|row| base64::engine::general_purpose::STANDARD.encode(index::encode(&row))),
        })
        .collect();
    Ok(EmbedReply {
        on_battery,
        results,
    })
}

#[cfg(not(ml_runtime))]
fn embed(ml: &Ml, items: Vec<EmbedItem>) -> Result<EmbedReply, String> {
    let decode = |_: &Path| Err::<(), String>("no runtime".into());
    let _ = (
        items.iter().map(stored).count(),
        look_at_all(&[], usize::from(on_battery()), &decode),
    );
    ml.ready()?;
    Err("no runtime".into())
}

#[tauri::command]
pub async fn smart_embed(
    ml: State<'_, Arc<Ml>>,
    items: Vec<EmbedItem>,
) -> Result<EmbedReply, String> {
    let ml = ml.inner().clone();
    crate::blocking(move || ml.gate.work(|| embed(&ml, items))).await
}

#[cfg(ml_runtime)]
fn query_embedding(ml: &Ml, query: &str) -> Result<Vec<f32>, String> {
    ml.clip.embed_query(query)
}

#[cfg(not(ml_runtime))]
fn query_embedding(_ml: &Ml, _query: &str) -> Result<Vec<f32>, String> {
    Err("no runtime".into())
}

#[tauri::command]
pub async fn smart_search(
    app: tauri::AppHandle,
    ml: State<'_, Arc<Ml>>,
    query: String,
) -> Result<Vec<Scored>, String> {
    let ml = ml.inner().clone();
    let db = app.state::<Arc<LocalDb>>().inner().clone();
    crate::blocking(move || {
        ml.ready()?;
        let query = query.trim();
        if query.is_empty() {
            return Ok(Vec::new());
        }
        let embedding = query_embedding(&ml, query)?;
        let floor = ml.setting("searchFloor", 0.15) as f32;
        let pool = ml.setting("searchPool", 1000.0) as usize;
        let model = ml.model_name();
        let rows = StoredRows { db: &db, model };
        ml.index
            .with(&rows, |m| scored(m.cosine(&embedding, floor, pool)))
    })
    .await
}

#[tauri::command]
pub async fn smart_similar(
    app: tauri::AppHandle,
    ml: State<'_, Arc<Ml>>,
    id: String,
) -> Result<Vec<Scored>, String> {
    let ml = ml.inner().clone();
    let db = app.state::<Arc<LocalDb>>().inner().clone();
    crate::blocking(move || {
        let model = ml.model_name();
        let Some(row) = db.read(|conn| index::current(conn, &model, &id))? else {
            return Ok(Vec::new());
        };
        let threshold = ml.setting("similarThreshold", 138.9) as f32;
        let count = ml.setting("similarCount", 100.0) as usize;
        let rows = StoredRows { db: &db, model };
        let found = ml
            .index
            .with(&rows, |m| m.inner_product(&row, threshold, count + 1))?;
        Ok(scored(
            found
                .into_iter()
                .filter(|(other, _)| *other != id)
                .take(count)
                .collect(),
        ))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::Gate;
    use super::download::tests::{Memory, sha, spec, temp_dir};
    use super::download::{Manager, PackState};
    use super::failures::{Failures, Trouble};
    use super::manifest::{Manifest, Pack};
    use super::{Outcome, embed_pictures};
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    fn pack(id: &str, requires: &[&str], files: Vec<super::manifest::FileSpec>) -> Pack {
        Pack {
            id: id.into(),
            title: id.into(),
            licence: "MIT".into(),
            source: "s".into(),
            platforms: None,
            requires: requires.iter().map(|s| s.to_string()).collect(),
            settings: Default::default(),
            files,
        }
    }

    fn manager(tag: &str) -> (Arc<Manager>, Arc<Mutex<Vec<PackState>>>) {
        let model = vec![7u8; 900_000];
        let lib = vec![3u8; 1000];
        let src = Memory {
            files: HashMap::from([
                ("https://x/m".to_string(), model.clone()),
                ("https://x/l".to_string(), lib.clone()),
            ]),
            cut_after: Mutex::new(None),
            opens: AtomicUsize::new(0),
            ignores_ranges: Default::default(),
        };
        let manifest = Manifest {
            packs: vec![
                pack("rt", &[], vec![spec("lib.dll", "https://x/l", &lib)]),
                pack(
                    "smart",
                    &["rt"],
                    vec![spec("m.onnx", "https://x/m", &model)],
                ),
            ],
        };
        assert_eq!(sha(&model).len(), 64);
        let seen: Arc<Mutex<Vec<PackState>>> = Arc::default();
        let log = seen.clone();
        let m = Manager::new(
            temp_dir(tag),
            "any".into(),
            manifest,
            Arc::new(src),
            Arc::new(move |s| log.lock().unwrap().push(s.state)),
        );
        (m, seen)
    }

    fn wait_for(m: &Manager, id: &str, state: PackState) {
        let start = Instant::now();
        while m.status(id).unwrap().state != state {
            assert!(
                start.elapsed() < Duration::from_secs(10),
                "{:?}",
                m.status(id)
            );
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    #[test]
    fn turning_off_stops_the_batch_and_waits_for_it() {
        let gate = Gate::new(|| "off");
        let (working, started) = std::sync::mpsc::channel();
        let ended = AtomicBool::new(false);
        std::thread::scope(|s| {
            let batch = s.spawn(|| {
                gate.work(|| {
                    working.send(()).unwrap();
                    while !gate.stopped() {
                        std::thread::sleep(Duration::from_millis(1));
                    }
                    ended.store(true, Ordering::SeqCst);
                    Err::<(), _>("stopped".to_string())
                })
            });
            started.recv().unwrap();
            assert!(gate.stop(|| ended.load(Ordering::SeqCst)));
            assert!(batch.join().unwrap().is_err());
        });
        assert_eq!(gate.work(|| Ok(1)), Ok(1));
    }

    #[test]
    fn a_picture_the_model_cannot_take_fails_alone() {
        let failures = Failures::default();
        let embed = |inputs: &[Vec<f32>]| {
            if inputs.iter().any(|i| i[0] < 0.0) {
                return Err(Trouble::Picture("no".into()));
            }
            Ok(inputs.to_vec())
        };
        let inputs = [vec![1.0], vec![-1.0], vec![2.0]];
        let run = || embed_pictures(&inputs, &["a", "bad", "b"], &failures, &embed);
        for _ in 0..2 {
            let rows = [Ok(vec![1.0]), Err(Outcome::Retry), Ok(vec![2.0])];
            assert_eq!(run().unwrap(), rows);
        }
        assert_eq!(run().unwrap()[1], Err(Outcome::Failed));
    }

    #[test]
    fn a_model_that_fails_for_every_picture_stops_the_pass() {
        let failures = Failures::default();
        let broken = |_: &[Vec<f32>]| Err(Trouble::Picture("broken".into()));
        let inputs = [vec![1.0], vec![2.0], vec![3.0]];
        let paths = ["a", "b", "c"];
        let all = embed_pictures(&inputs, &paths, &failures, &broken);
        assert_eq!(all, Err("broken".to_string()));
        let missing = |_: &[Vec<f32>]| Err(Trouble::Model("no file".into()));
        let one = embed_pictures(&inputs[..1], &paths[..1], &failures, &missing);
        assert_eq!(one, Err("no file".to_string()));
    }

    #[test]
    fn installs_a_pack_with_what_it_requires() {
        let (m, seen) = manager("install");
        let before = m.status("smart").unwrap();
        assert_eq!(before.state, PackState::Absent);
        assert_eq!(before.total, 901_000);
        m.install("smart").unwrap();
        wait_for(&m, "smart", PackState::Ready);
        assert!(m.is_ready("rt"));
        assert_eq!(seen.lock().unwrap().last(), Some(&PackState::Ready));
    }

    #[test]
    fn remove_deletes_the_pack_and_what_only_it_needed() {
        let (m, _) = manager("remove");
        m.install("smart").unwrap();
        wait_for(&m, "smart", PackState::Ready);
        m.remove("smart", &|_| false).unwrap();
        assert_eq!(m.status("smart").unwrap().state, PackState::Absent);
        assert!(!m.dir("smart").exists());
        assert!(!m.dir("rt").exists());
    }

    #[test]
    fn a_loaded_runtime_is_marked_and_not_reused_until_purged() {
        let (m, _) = manager("loaded");
        m.install("smart").unwrap();
        wait_for(&m, "smart", PackState::Ready);
        assert!(!m.status("smart").unwrap().needs_restart);
        m.remove("smart", &|p| p == "rt").unwrap();
        assert!(m.dir("rt").join(super::download::REMOVE_MARKER).exists());
        assert!(!m.is_ready("smart"));
        m.install("smart").unwrap();
        wait_for(&m, "smart", PackState::Failed);
        assert!(m.status("smart").unwrap().needs_restart);
    }

    struct SlowLibrary {
        opens: Mutex<Vec<String>>,
    }

    impl super::download::Source for SlowLibrary {
        fn open(
            &self,
            want: &super::Wanted,
            _cancel: &Arc<AtomicBool>,
        ) -> Result<super::Opened, String> {
            self.opens.lock().unwrap().push(want.url.to_string());
            std::thread::sleep(Duration::from_millis(150));
            let body = Box::new(std::io::Cursor::new(vec![7u8; want.len as usize]));
            Ok(super::Opened {
                from: want.from,
                body,
            })
        }
    }

    fn two_packs(tag: &str) -> (Arc<Manager>, Arc<SlowLibrary>) {
        let file = |name: &str| vec![spec(name, &format!("https://x/{name}"), &[7u8; 10])];
        let packs = vec![
            pack("rt", &[], file("lib")),
            pack("smart", &["rt"], file("clip")),
            pack("text", &["rt"], file("rec")),
        ];
        let source = Arc::new(SlowLibrary {
            opens: Mutex::default(),
        });
        let m = Manager::new(
            temp_dir(tag),
            "any".into(),
            Manifest { packs },
            source.clone(),
            Arc::new(|_| ()),
        );
        (m, source)
    }

    #[test]
    fn two_packs_installed_at_once_fetch_the_runtime_they_share_only_once() {
        let (m, source) = two_packs("together");
        m.install("smart").unwrap();
        m.install("text").unwrap();
        wait_for(&m, "smart", PackState::Ready);
        wait_for(&m, "text", PackState::Ready);
        let mut opens = source.opens.lock().unwrap().clone();
        opens.sort();
        assert_eq!(opens, ["https://x/clip", "https://x/lib", "https://x/rec"]);
    }

    #[test]
    fn cancelling_one_pack_leaves_the_runtime_to_the_other() {
        let (m, _) = two_packs("cancel-one");
        m.install("smart").unwrap();
        m.install("text").unwrap();
        m.cancel("smart");
        wait_for(&m, "text", PackState::Ready);
        wait_for(&m, "smart", PackState::Absent);
    }

    #[test]
    fn removing_one_pack_keeps_the_runtime_the_other_still_needs() {
        let (m, _) = two_packs("remove-one");
        for id in ["smart", "text"] {
            m.install(id).unwrap();
            wait_for(&m, id, PackState::Ready);
        }
        m.remove("smart", &|_| true).unwrap();
        assert!(m.is_ready("text"));
        assert_eq!(m.status("smart").unwrap().state, PackState::Absent);
        m.remove("text", &|_| false).unwrap();
        assert!(!m.dir("rt").exists());
    }

    struct Panics;

    impl super::download::Source for Panics {
        fn open(
            &self,
            _want: &super::Wanted,
            _cancel: &Arc<std::sync::atomic::AtomicBool>,
        ) -> Result<super::Opened, String> {
            panic!("no reactor");
        }
    }

    #[test]
    fn a_download_that_panics_fails_instead_of_hanging() {
        let model = vec![7u8; 10];
        let manifest = Manifest {
            packs: vec![pack(
                "smart",
                &[],
                vec![spec("m.onnx", "https://x/m", &model)],
            )],
        };
        let m = Manager::new(
            temp_dir("panics"),
            "any".into(),
            manifest,
            Arc::new(Panics),
            Arc::new(|_| ()),
        );
        m.install("smart").unwrap();
        wait_for(&m, "smart", PackState::Failed);
        assert!(
            m.status("smart")
                .unwrap()
                .error
                .unwrap()
                .contains("unexpectedly")
        );
        m.install("smart").unwrap();
        wait_for(&m, "smart", PackState::Failed);
    }

    struct NeverAnswers(AtomicUsize);

    impl super::download::Source for NeverAnswers {
        fn open(
            &self,
            _want: &super::Wanted,
            cancel: &Arc<std::sync::atomic::AtomicBool>,
        ) -> Result<super::Opened, String> {
            use std::sync::atomic::Ordering;
            self.0.fetch_add(1, Ordering::Relaxed);
            while !cancel.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(5));
            }
            Err("cancelled".into())
        }
    }

    #[test]
    fn an_install_after_a_cancel_starts_a_new_run_and_a_removal_ends_it() {
        let opens = Arc::new(NeverAnswers(AtomicUsize::new(0)));
        let bytes = vec![7u8; 10];
        let manifest = Manifest {
            packs: vec![pack("smart", &[], vec![spec("m", "https://x/m", &bytes)])],
        };
        let root = temp_dir("never");
        let m = Manager::new(
            root,
            "any".into(),
            manifest,
            opens.clone(),
            Arc::new(|_| ()),
        );
        let waits = |n: usize| {
            let start = Instant::now();
            while opens.0.load(std::sync::atomic::Ordering::Relaxed) < n {
                assert!(start.elapsed() < Duration::from_secs(10));
                std::thread::sleep(Duration::from_millis(5));
            }
        };
        m.install("smart").unwrap();
        waits(1);
        assert!(m.cancel("smart"));
        assert_eq!(m.install("smart").unwrap().state, PackState::Downloading);
        waits(2);
        m.remove("smart", &|_| false).unwrap();
        let after = m.status("smart").unwrap();
        assert_eq!((after.state, after.error), (PackState::Absent, None));
    }

    fn file_with(tag: &str, bytes: &[u8]) -> String {
        let path = temp_dir(tag).join("a.jpg");
        std::fs::write(&path, bytes).unwrap();
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn tells_a_broken_picture_from_one_that_cannot_be_read_now() {
        use super::Outcome;
        let good = file_with("good", b"fine");
        let broken = file_with("broken", b"broken");
        let panics = file_with("panics", b"panics");
        let away = format!("{good}.gone");
        let decode = |path: &std::path::Path| match std::fs::read(path) {
            Ok(b) if b == b"fine" => Ok(b.len()),
            Ok(b) if b == b"panics" => panic!("a decoder bug"),
            Ok(_) => Err("not a picture".to_string()),
            Err(e) => Err(e.to_string()),
        };
        let paths = [broken, panics, away, good];
        for threads in [1, 4] {
            assert_eq!(
                super::look_at_all(&paths, threads, &decode),
                [
                    Err(Outcome::Failed),
                    Err(Outcome::Failed),
                    Err(Outcome::Retry),
                    Ok(4)
                ]
            );
        }
    }

    #[test]
    fn a_resume_takes_the_rest_or_the_whole_file_and_nothing_else() {
        use super::{Wanted, answered_from};
        use reqwest::StatusCode;
        let want = |from, whole| Wanted {
            url: "https://x/a",
            from,
            len: 10,
            whole,
        };
        let rest = want(5, Some(15));
        let partial = StatusCode::PARTIAL_CONTENT;
        assert_eq!(
            answered_from(partial, Some("bytes 5-14/15"), Some(10), &rest),
            Ok(5)
        );
        assert!(answered_from(partial, Some("bytes 0-14/15"), Some(15), &rest).is_err());
        assert!(answered_from(partial, None, Some(10), &rest).is_err());
        assert_eq!(answered_from(StatusCode::OK, None, Some(15), &rest), Ok(0));
        assert!(answered_from(StatusCode::OK, None, Some(99), &rest).is_err());
        assert!(answered_from(StatusCode::OK, None, Some(99), &want(5, None)).is_err());
        assert!(answered_from(StatusCode::NOT_FOUND, None, None, &rest).is_err());
    }

    #[test]
    fn a_waiting_request_ends_when_it_is_cancelled() {
        let cancel = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let set = cancel.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(50));
            set.store(true, std::sync::atomic::Ordering::Relaxed);
        });
        let started = Instant::now();
        assert!(super::unless_cancelled(&cancel, std::future::pending::<()>()).is_none());
        assert!(started.elapsed() < Duration::from_secs(5));
    }
}
