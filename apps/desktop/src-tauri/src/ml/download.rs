use std::collections::{HashMap, HashSet};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use sha2::{Digest, Sha256};

use super::manifest::{Compression, FileSpec, Manifest, Pack};
use crate::texts::tr;

pub const PART_EXT: &str = "part";
pub const REMOVE_MARKER: &str = ".remove";
const CHUNK: usize = 256 * 1024;
const PROGRESS_EVERY: Duration = Duration::from_millis(250);
const CLAIM_POLL: Duration = Duration::from_millis(50);
const STOP_LIMIT: Duration = Duration::from_secs(30);

pub struct Wanted<'a> {
    pub url: &'a str,
    pub from: u64,
    pub len: u64,
    pub whole: Option<u64>,
}

pub struct Opened {
    pub from: u64,
    pub body: Box<dyn Read + Send>,
}

pub trait Source: Send + Sync + 'static {
    fn open(&self, want: &Wanted, cancel: &Arc<AtomicBool>) -> Result<Opened, String>;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fetched {
    Done,
    Cancelled,
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn part_of(path: &Path) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(".");
    name.push(PART_EXT);
    path.with_file_name(name)
}

pub fn sha256_file(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; CHUNK];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            return Ok(hex(&hasher.finalize()));
        }
        hasher.update(&buf[..n]);
    }
}

fn len_of(path: &Path) -> Option<u64> {
    fs::metadata(path)
        .ok()
        .filter(|m| m.is_file())
        .map(|m| m.len())
}

pub fn is_complete(dir: &Path, spec: &FileSpec) -> bool {
    len_of(&dir.join(&spec.name)) == Some(spec.size)
}

pub fn partial_len(dir: &Path, spec: &FileSpec) -> u64 {
    if is_complete(dir, spec) {
        return spec.download_len();
    }
    len_of(&part_of(&dir.join(&spec.name)))
        .unwrap_or(0)
        .min(spec.download_len())
}

fn checksum_error(name: &str) -> String {
    format!(
        "{name}: {}",
        tr(
            "the download is damaged (its checksum does not match), so it was deleted",
            "der Download ist beschädigt (die Prüfsumme stimmt nicht) und wurde gelöscht",
            "le téléchargement est endommagé (sa somme de contrôle ne correspond pas) : il a été supprimé"
        )
    )
}

fn finish(
    dir: &Path,
    spec: &FileSpec,
    part: &Path,
    raw_hash: Option<Sha256>,
) -> Result<(), String> {
    let target = dir.join(&spec.name);
    let digest = match spec.compression {
        Compression::None => hex(&raw_hash.unwrap_or_default().finalize()),
        Compression::Deflate => {
            let staged = target.with_file_name(format!("{}.inflating", spec.name));
            let result = inflate(part, &staged, spec.size);
            match result {
                Ok(digest) if digest == spec.sha256 => {
                    fs::rename(&staged, &target).map_err(|e| e.to_string())?;
                    let _ = fs::remove_file(part);
                    return Ok(());
                }
                Ok(_) => {
                    let _ = fs::remove_file(&staged);
                    let _ = fs::remove_file(part);
                    return Err(checksum_error(&spec.name));
                }
                Err(e) => {
                    let _ = fs::remove_file(&staged);
                    let _ = fs::remove_file(part);
                    return Err(format!("{}: {e}", spec.name));
                }
            }
        }
    };
    if digest != spec.sha256 || len_of(part) != Some(spec.size) {
        let _ = fs::remove_file(part);
        return Err(checksum_error(&spec.name));
    }
    fs::rename(part, &target).map_err(|e| e.to_string())
}

fn inflate(part: &Path, staged: &Path, size: u64) -> Result<String, String> {
    let input = File::open(part).map_err(|e| e.to_string())?;
    let mut decoder =
        flate2::read::DeflateDecoder::new(std::io::BufReader::new(input)).take(size + 1);
    let mut out = File::create(staged).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; CHUNK];
    loop {
        let n = decoder.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
    }
    out.sync_all().map_err(|e| e.to_string())?;
    Ok(hex(&hasher.finalize()))
}

pub fn fetch_file(
    source: &dyn Source,
    dir: &Path,
    spec: &FileSpec,
    cancel: &Arc<AtomicBool>,
    progress: &mut dyn FnMut(u64),
) -> Result<Fetched, String> {
    if is_complete(dir, spec) {
        progress(spec.download_len());
        return Ok(Fetched::Done);
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let part = part_of(&dir.join(&spec.name));
    let want = spec.download_len();
    let mut have = len_of(&part).unwrap_or(0);
    if have > want {
        fs::remove_file(&part).map_err(|e| e.to_string())?;
        have = 0;
    }
    let mut hasher = (spec.compression == Compression::None).then(Sha256::new);
    if let Some(h) = hasher.as_mut()
        && have > 0
    {
        let mut file = File::open(&part).map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; CHUNK];
        loop {
            let n = file.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            h.update(&buf[..n]);
        }
    }
    progress(have);
    if have < want {
        let offset = spec.range.map_or(0, |r| r.offset);
        let wanted = Wanted {
            url: &spec.url,
            from: offset + have,
            len: want - have,
            whole: spec.range.is_none().then_some(want),
        };
        let opened = match source.open(&wanted, cancel) {
            Ok(opened) => opened,
            Err(_) if cancel.load(Ordering::Relaxed) => return Ok(Fetched::Cancelled),
            Err(e) => return Err(e),
        };
        if opened.from != wanted.from {
            fs::remove_file(&part).map_err(|e| e.to_string())?;
            have = 0;
            hasher = hasher.map(|_| Sha256::new());
            progress(have);
        }
        let mut body = opened.body;
        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&part)
            .map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; CHUNK];
        while have < want {
            if cancel.load(Ordering::Relaxed) {
                file.sync_all().map_err(|e| e.to_string())?;
                return Ok(Fetched::Cancelled);
            }
            let room = ((want - have) as usize).min(buf.len());
            let n = match body.read(&mut buf[..room]) {
                Err(_) if cancel.load(Ordering::Relaxed) => continue,
                read => read.map_err(|e| e.to_string())?,
            };
            if n == 0 {
                file.sync_all().map_err(|e| e.to_string())?;
                return Err(format!(
                    "{}: {}",
                    spec.name,
                    tr(
                        "the download ended early",
                        "der Download brach vorzeitig ab",
                        "le téléchargement s’est terminé trop tôt"
                    )
                ));
            }
            file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            if let Some(h) = hasher.as_mut() {
                h.update(&buf[..n]);
            }
            have += n as u64;
            progress(have);
        }
        file.sync_all().map_err(|e| e.to_string())?;
    }
    if cancel.load(Ordering::Relaxed) {
        return Ok(Fetched::Cancelled);
    }
    finish(dir, spec, &part, hasher)?;
    Ok(Fetched::Done)
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum PackState {
    Unavailable,
    Absent,
    Downloading,
    Ready,
    Failed,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PackStatus {
    pub id: String,
    pub state: PackState,
    pub done: u64,
    pub total: u64,
    pub error: Option<String>,
    pub needs_restart: bool,
}

struct Job {
    cancel: Arc<AtomicBool>,
    finished: AtomicBool,
    done: AtomicU64,
}

struct Claim<'a> {
    claimed: &'a Mutex<HashSet<String>>,
    id: String,
}

impl Drop for Claim<'_> {
    fn drop(&mut self) {
        let mut claimed = self.claimed.lock().unwrap_or_else(|e| e.into_inner());
        claimed.remove(&self.id);
    }
}

pub struct Manager {
    root: PathBuf,
    platform: String,
    manifest: Manifest,
    source: Arc<dyn Source>,
    jobs: Mutex<HashMap<String, Arc<Job>>>,
    errors: Mutex<HashMap<String, String>>,
    changing: Mutex<()>,
    claimed: Mutex<HashSet<String>>,
    notify: Arc<dyn Fn(PackStatus) + Send + Sync>,
}

impl Manager {
    pub fn new(
        root: PathBuf,
        platform: String,
        manifest: Manifest,
        source: Arc<dyn Source>,
        notify: Arc<dyn Fn(PackStatus) + Send + Sync>,
    ) -> Arc<Manager> {
        purge_marked(&root);
        Arc::new(Manager {
            root,
            platform,
            manifest,
            source,
            jobs: Mutex::default(),
            errors: Mutex::default(),
            changing: Mutex::default(),
            claimed: Mutex::default(),
            notify,
        })
    }

    pub fn manifest(&self) -> &Manifest {
        &self.manifest
    }

    pub fn dir(&self, id: &str) -> PathBuf {
        self.root.join(id)
    }

    fn running(&self, id: &str) -> Option<Arc<Job>> {
        let jobs = self.jobs.lock().unwrap_or_else(|e| e.into_inner());
        jobs.get(id)
            .filter(|j| !j.finished.load(Ordering::Acquire))
            .cloned()
    }

    fn pack_ready(&self, pack: &Pack) -> bool {
        let dir = self.dir(&pack.id);
        !dir.join(REMOVE_MARKER).exists() && pack.files.iter().all(|f| is_complete(&dir, f))
    }

    pub fn is_ready(&self, id: &str) -> bool {
        let packs = self.manifest.closure(id, &self.platform);
        !packs.is_empty() && packs.iter().all(|p| self.pack_ready(p))
    }

    pub fn status(&self, id: &str) -> Option<PackStatus> {
        self.manifest.pack(id)?;
        let packs = self.manifest.closure(id, &self.platform);
        let total = self.manifest.download_size(id, &self.platform);
        let marked = |p: &&Pack| self.dir(&p.id).join(REMOVE_MARKER).exists();
        let needs_restart = packs.iter().any(marked);
        let base = |state, done, error| PackStatus {
            id: id.to_string(),
            state,
            done,
            total,
            error,
            needs_restart,
        };
        if packs.is_empty() || !super::runtime_available() {
            return Some(base(PackState::Unavailable, 0, None));
        }
        if let Some(job) = self.running(id) {
            return Some(base(
                PackState::Downloading,
                job.done.load(Ordering::Relaxed),
                None,
            ));
        }
        let on_disk: u64 = packs
            .iter()
            .filter(|p| !marked(p))
            .flat_map(|p| {
                p.files
                    .iter()
                    .map(move |f| partial_len(&self.dir(&p.id), f))
            })
            .sum();
        if packs.iter().all(|p| self.pack_ready(p)) {
            return Some(base(PackState::Ready, total, None));
        }
        let error = self
            .errors
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(id)
            .cloned();
        let state = if error.is_some() {
            PackState::Failed
        } else {
            PackState::Absent
        };
        Some(base(state, on_disk, error))
    }

    pub fn install(self: &Arc<Manager>, id: &str) -> Result<PackStatus, String> {
        if self.manifest.closure(id, &self.platform).is_empty() || !super::runtime_available() {
            return Err(tr(
                "This is not available on this computer",
                "Das ist auf diesem Computer nicht verfügbar",
                "Ce n’est pas disponible sur cet ordinateur",
            )
            .into());
        }
        let _one_at_a_time = self.changing.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(job) = self.running(id) {
            if !job.cancel.load(Ordering::Relaxed) {
                return self.status(id).ok_or_else(|| "unknown pack".into());
            }
            self.wait_stopped(id)?;
        }
        let job = Arc::new(Job {
            cancel: Arc::default(),
            finished: AtomicBool::new(false),
            done: AtomicU64::new(0),
        });
        self.jobs
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(id.to_string(), job.clone());
        self.errors
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(id);
        let manager = self.clone();
        let pack_id = id.to_string();
        std::thread::Builder::new()
            .name(format!("lpview-download-{id}"))
            .spawn(move || {
                let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    manager.run(&pack_id, &job)
                }))
                .unwrap_or_else(|_| {
                    Err(tr(
                        "the download stopped unexpectedly",
                        "der Download brach unerwartet ab",
                        "le téléchargement s’est arrêté de façon inattendue",
                    )
                    .into())
                });
                if let Err(e) = outcome {
                    manager
                        .errors
                        .lock()
                        .unwrap_or_else(|e| e.into_inner())
                        .insert(pack_id.clone(), e);
                }
                job.finished.store(true, Ordering::Release);
                if let Some(status) = manager.status(&pack_id) {
                    (manager.notify)(status);
                }
            })
            .map_err(|e| e.to_string())?;
        self.status(id).ok_or_else(|| "unknown pack".into())
    }

    fn claim(&self, id: &str, cancel: &AtomicBool) -> Option<Claim<'_>> {
        while !cancel.load(Ordering::Relaxed) {
            let mut claimed = self.claimed.lock().unwrap_or_else(|e| e.into_inner());
            if claimed.insert(id.to_string()) {
                return Some(Claim {
                    claimed: &self.claimed,
                    id: id.to_string(),
                });
            }
            drop(claimed);
            std::thread::sleep(CLAIM_POLL);
        }
        None
    }

    fn run(&self, id: &str, job: &Job) -> Result<(), String> {
        let packs = self.manifest.closure(id, &self.platform);
        for pack in &packs {
            let marker = self.dir(&pack.id).join(REMOVE_MARKER);
            if marker.exists() {
                return Err(tr(
                    "Restart the app to go on: the deleted files are still in use. The download then starts by itself.",
                    "Starte die App neu, um fortzufahren: Die gelöschten Dateien sind noch in Gebrauch. Danach beginnt der Download von selbst.",
                    "Redémarrez l’application pour continuer : les fichiers supprimés sont encore utilisés. Le téléchargement démarre ensuite tout seul.",
                )
                .into());
            }
        }
        let mut before = 0u64;
        let mut last = Instant::now() - PROGRESS_EVERY;
        for pack in packs {
            let Some(_claim) = self.claim(&pack.id, &job.cancel) else {
                return Ok(());
            };
            let dir = self.dir(&pack.id);
            for spec in &pack.files {
                let base = before;
                let mut progress = |n: u64| {
                    job.done.store(base + n, Ordering::Relaxed);
                    if last.elapsed() >= PROGRESS_EVERY {
                        last = Instant::now();
                        if let Some(status) = self.status(id) {
                            (self.notify)(status);
                        }
                    }
                };
                match fetch_file(self.source.as_ref(), &dir, spec, &job.cancel, &mut progress)? {
                    Fetched::Done => before += spec.download_len(),
                    Fetched::Cancelled => return Ok(()),
                }
            }
        }
        Ok(())
    }

    pub fn cancel(&self, id: &str) -> bool {
        match self.running(id) {
            Some(job) => {
                job.cancel.store(true, Ordering::Relaxed);
                true
            }
            None => false,
        }
    }

    fn wait_stopped(&self, id: &str) -> Result<(), String> {
        let start = Instant::now();
        while self.running(id).is_some() {
            if start.elapsed() > STOP_LIMIT {
                return Err(tr(
                    "the download did not stop in time",
                    "der Download hielt nicht rechtzeitig an",
                    "le téléchargement ne s’est pas arrêté à temps",
                )
                .into());
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        Ok(())
    }

    pub fn remove(&self, id: &str, still_loaded: &dyn Fn(&str) -> bool) -> Result<(), String> {
        let _one_at_a_time = self.changing.lock().unwrap_or_else(|e| e.into_inner());
        self.cancel(id);
        self.wait_stopped(id)?;
        self.errors
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(id);
        let packs = self.manifest.closure(id, &self.platform);
        let kept: Vec<String> = self
            .manifest
            .packs
            .iter()
            .filter(|p| {
                !packs.iter().any(|r| r.id == p.id)
                    && (self.running(&p.id).is_some() || self.pack_ready(p))
            })
            .flat_map(|p| self.manifest.closure(&p.id, &self.platform))
            .map(|p| p.id.clone())
            .collect();
        for pack in packs.iter().filter(|p| !kept.contains(&p.id)) {
            let dir = self.dir(&pack.id);
            if !dir.exists() {
                continue;
            }
            if still_loaded(&pack.id) || fs::remove_dir_all(&dir).is_err() {
                fs::write(dir.join(REMOVE_MARKER), b"").map_err(|e| e.to_string())?;
            }
        }
        if let Some(status) = self.status(id) {
            (self.notify)(status);
        }
        Ok(())
    }
}

fn purge_marked(root: &Path) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let dir = entry.path();
        if dir.join(REMOVE_MARKER).exists() {
            let _ = fs::remove_dir_all(&dir);
        }
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::io::Cursor;
    use std::sync::atomic::AtomicUsize;

    pub struct Memory {
        pub files: HashMap<String, Vec<u8>>,
        pub cut_after: Mutex<Option<usize>>,
        pub opens: AtomicUsize,
        pub ignores_ranges: AtomicBool,
    }

    struct Cut {
        inner: Cursor<Vec<u8>>,
        left: usize,
    }

    impl Read for Cut {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            if self.left == 0 {
                return Err(std::io::Error::other("connection reset"));
            }
            let room = buf.len().min(self.left);
            let n = self.inner.read(&mut buf[..room])?;
            self.left -= n;
            Ok(n)
        }
    }

    impl Source for Memory {
        fn open(&self, want: &Wanted, _cancel: &Arc<AtomicBool>) -> Result<Opened, String> {
            self.opens.fetch_add(1, Ordering::Relaxed);
            let all = self.files.get(want.url).ok_or("404")?;
            let whole = self.ignores_ranges.load(Ordering::Relaxed);
            let from = if whole { 0 } else { want.from as usize };
            let end = (want.from + want.len).min(all.len() as u64) as usize;
            let inner = Cursor::new(all[from..end].to_vec());
            let body: Box<dyn Read + Send> = match self.cut_after.lock().unwrap().take() {
                Some(left) => Box::new(Cut { inner, left }),
                None => Box::new(inner),
            };
            let from = from as u64;
            Ok(Opened { from, body })
        }
    }

    pub fn sha(bytes: &[u8]) -> String {
        hex(&Sha256::digest(bytes))
    }

    pub fn spec(name: &str, url: &str, bytes: &[u8]) -> FileSpec {
        FileSpec {
            name: name.into(),
            url: url.into(),
            range: None,
            compression: Compression::None,
            size: bytes.len() as u64,
            sha256: sha(bytes),
        }
    }

    pub fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "lpview-ml-{tag}-{}-{}",
            std::process::id(),
            rand_tag()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn rand_tag() -> u64 {
        static N: AtomicU64 = AtomicU64::new(0);
        N.fetch_add(1, Ordering::Relaxed)
    }

    fn memory(files: &[(&str, Vec<u8>)]) -> Memory {
        Memory {
            files: files
                .iter()
                .map(|(u, b)| (u.to_string(), b.clone()))
                .collect(),
            cut_after: Mutex::new(None),
            opens: AtomicUsize::new(0),
            ignores_ranges: AtomicBool::new(false),
        }
    }

    fn body(n: usize) -> Vec<u8> {
        (0..n).map(|i| (i * 31 % 251) as u8).collect()
    }

    #[test]
    fn downloads_verifies_and_renames() {
        let dir = temp_dir("plain");
        let bytes = body(600_000);
        let src = memory(&[("https://x/a", bytes.clone())]);
        let s = spec("a.onnx", "https://x/a", &bytes);
        let mut seen = 0;
        let got = fetch_file(&src, &dir, &s, &Arc::default(), &mut |n| seen = n).unwrap();
        assert_eq!(got, Fetched::Done);
        assert_eq!(seen, 600_000);
        assert_eq!(fs::read(dir.join("a.onnx")).unwrap(), bytes);
        assert!(!dir.join("a.onnx.part").exists());
    }

    #[test]
    fn resumes_after_a_broken_connection_without_fetching_again() {
        let dir = temp_dir("resume");
        let bytes = body(700_000);
        let src = memory(&[("https://x/a", bytes.clone())]);
        *src.cut_after.lock().unwrap() = Some(300_000);
        let s = spec("a.onnx", "https://x/a", &bytes);
        let cancel = Arc::new(AtomicBool::new(false));
        assert!(fetch_file(&src, &dir, &s, &cancel, &mut |_| ()).is_err());
        assert_eq!(
            fs::metadata(dir.join("a.onnx.part")).unwrap().len(),
            300_000
        );
        let mut first = None;
        let got = fetch_file(&src, &dir, &s, &cancel, &mut |n| {
            first.get_or_insert(n);
        })
        .unwrap();
        assert_eq!(got, Fetched::Done);
        assert_eq!(first, Some(300_000));
        assert_eq!(fs::read(dir.join("a.onnx")).unwrap(), bytes);
    }

    #[test]
    fn starts_over_when_the_server_answers_a_resume_with_the_whole_file() {
        let dir = temp_dir("whole");
        let bytes = body(700_000);
        let src = memory(&[("https://x/a", bytes.clone())]);
        *src.cut_after.lock().unwrap() = Some(300_000);
        src.ignores_ranges.store(true, Ordering::Relaxed);
        let s = spec("a.onnx", "https://x/a", &bytes);
        let cancel = Arc::default();
        assert!(fetch_file(&src, &dir, &s, &cancel, &mut |_| ()).is_err());
        let got = fetch_file(&src, &dir, &s, &cancel, &mut |_| ()).unwrap();
        assert_eq!(got, Fetched::Done);
        assert_eq!(fs::read(dir.join("a.onnx")).unwrap(), bytes);
    }

    #[test]
    fn inflating_stops_at_the_expected_size() {
        let dir = temp_dir("bomb");
        let mut enc =
            flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::default());
        enc.write_all(&vec![0u8; 5_000_000]).unwrap();
        let part = dir.join("z.part");
        fs::write(&part, enc.finish().unwrap()).unwrap();
        let staged = dir.join("z");
        inflate(&part, &staged, 1000).unwrap();
        assert_eq!(fs::metadata(staged).unwrap().len(), 1001);
    }

    #[test]
    fn a_cancelled_download_keeps_its_part_and_never_becomes_the_file() {
        let dir = temp_dir("cancel");
        let bytes = body(700_000);
        let src = memory(&[("https://x/a", bytes.clone())]);
        let s = spec("a.onnx", "https://x/a", &bytes);
        let cancel = Arc::new(AtomicBool::new(false));
        let got = fetch_file(&src, &dir, &s, &cancel, &mut |n| {
            if n >= 262_144 {
                cancel.store(true, Ordering::Relaxed);
            }
        })
        .unwrap();
        assert_eq!(got, Fetched::Cancelled);
        assert!(!dir.join("a.onnx").exists());
        assert!(dir.join("a.onnx.part").exists());
    }

    #[test]
    fn a_wrong_checksum_deletes_the_part() {
        let dir = temp_dir("bad");
        let bytes = body(1000);
        let src = memory(&[("https://x/a", bytes.clone())]);
        let mut s = spec("a.onnx", "https://x/a", &bytes);
        s.sha256 = sha(b"something else");
        let err = fetch_file(&src, &dir, &s, &Arc::default(), &mut |_| ()).unwrap_err();
        assert!(err.contains("a.onnx"), "{err}");
        assert!(!dir.join("a.onnx").exists());
        assert!(!dir.join("a.onnx.part").exists());
    }

    #[test]
    fn a_deflated_member_is_fetched_by_range_and_inflated() {
        let dir = temp_dir("zip");
        let content = body(50_000);
        let mut enc =
            flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::default());
        enc.write_all(&content).unwrap();
        let compressed = enc.finish().unwrap();
        let mut archive = b"HEADER-BYTES".to_vec();
        let offset = archive.len() as u64;
        archive.extend_from_slice(&compressed);
        archive.extend_from_slice(b"TRAILER");
        let src = memory(&[("https://x/z.zip", archive)]);
        let s = FileSpec {
            name: "lib.dll".into(),
            url: "https://x/z.zip".into(),
            range: Some(super::super::manifest::ByteRange {
                offset,
                length: compressed.len() as u64,
            }),
            compression: Compression::Deflate,
            size: content.len() as u64,
            sha256: sha(&content),
        };
        assert_eq!(
            fetch_file(&src, &dir, &s, &Arc::default(), &mut |_| ()).unwrap(),
            Fetched::Done
        );
        assert_eq!(fs::read(dir.join("lib.dll")).unwrap(), content);
        assert!(!dir.join("lib.dll.part").exists());
    }

    #[test]
    fn a_finished_file_is_not_fetched_again() {
        let dir = temp_dir("done");
        let bytes = body(1000);
        fs::write(dir.join("a.onnx"), &bytes).unwrap();
        let src = memory(&[("https://x/a", bytes.clone())]);
        let s = spec("a.onnx", "https://x/a", &bytes);
        fetch_file(&src, &dir, &s, &Arc::default(), &mut |_| ()).unwrap();
        assert_eq!(src.opens.load(Ordering::Relaxed), 0);
    }

    #[test]
    fn a_marked_folder_is_purged_at_start() {
        let root = temp_dir("purge");
        fs::create_dir_all(root.join("p")).unwrap();
        fs::write(root.join("p").join("x"), b"1").unwrap();
        fs::write(root.join("p").join(REMOVE_MARKER), b"").unwrap();
        fs::create_dir_all(root.join("q")).unwrap();
        purge_marked(&root);
        assert!(!root.join("p").exists());
        assert!(root.join("q").exists());
    }
}
