use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::http::{Response, StatusCode};
use tokio::sync::{Semaphore, oneshot};

pub const USER_AGENT: &str = concat!(
    "LibrePhotos-Viewer/",
    env!("CARGO_PKG_VERSION"),
    " (+https://github.com/LibrePhotos/librephotos)"
);
pub const TILE_SERVER: &str = "https://tile.openstreetmap.org";
pub const MIN_KEEP_SECS: u64 = 7 * 24 * 3600;
pub const MAX_DOWNLOADS: usize = 2;
pub const MAX_ZOOM: u8 = 19;
pub const DEFAULT_CAP_BYTES: u64 = 256 << 20;
pub const MAX_WANTED: usize = 512;
const SWEEP_EVERY: u64 = 200;
const SWEEP_TARGET: f64 = 0.9;
const BROWSER_KEEP_SECS: u64 = 24 * 3600;
const SLOW_DOWN_SECS: u64 = 600;
const BLOCKED_SECS: u64 = 3600;
const MAX_BACK_OFF_SECS: u64 = 24 * 3600;
const MAGIC: &[u8; 4] = b"LPM1";
const MAX_OWNER_LEN: usize = 16;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct TileId {
    pub z: u8,
    pub x: u32,
    pub y: u32,
}

impl TileId {
    pub fn new(z: u32, x: u32, y: u32) -> Option<Self> {
        let z = u8::try_from(z).ok().filter(|z| *z <= MAX_ZOOM)?;
        (u64::from(x) < 1u64 << z && u64::from(y) < 1u64 << z).then_some(Self { z, x, y })
    }

    pub fn url(&self) -> String {
        format!("{TILE_SERVER}/{}/{}/{}.png", self.z, self.x, self.y)
    }

    fn file(&self, dir: &Path) -> PathBuf {
        dir.join(self.z.to_string())
            .join(self.x.to_string())
            .join(format!("{}.tile", self.y))
    }
}

pub fn is_osm_url(uri_path: &str) -> bool {
    uri_path.starts_with("/osm/")
}

pub fn parse(uri_path: &str) -> Result<TileId, String> {
    let rest = uri_path
        .strip_prefix("/osm/")
        .and_then(|r| r.strip_suffix(".png"))
        .ok_or("not a map tile")?;
    let mut parts = rest.split('/');
    let (Some(z), Some(x), Some(y), None) =
        (parts.next(), parts.next(), parts.next(), parts.next())
    else {
        return Err("not a map tile".into());
    };
    let z: u32 = z.parse().map_err(|_| "bad zoom")?;
    let x: u32 = x.parse().map_err(|_| "bad x")?;
    let y: u32 = y.parse().map_err(|_| "bad y")?;
    TileId::new(z, x, y).ok_or_else(|| "tile outside the map".into())
}

fn valid_owner(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= MAX_OWNER_LEN
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

pub fn owner(query: Option<&str>) -> Option<String> {
    query?
        .split('&')
        .find_map(|pair| pair.strip_prefix("map="))
        .filter(|name| valid_owner(name))
        .map(str::to_owned)
}

pub fn max_age(cache_control: Option<&str>) -> Option<u64> {
    cache_control?.split(',').find_map(|d| {
        let (k, v) = d.trim().split_once('=')?;
        k.trim()
            .eq_ignore_ascii_case("max-age")
            .then(|| v.trim().trim_matches('"').parse().ok())
            .flatten()
    })
}

pub fn keep_until(now: u64, cache_control: Option<&str>) -> u64 {
    now + max_age(cache_control).unwrap_or(0).max(MIN_KEEP_SECS)
}

pub fn back_off(status: u16, retry_after: Option<&str>) -> Option<u64> {
    let default = match status {
        429 => SLOW_DOWN_SECS,
        403 | 418 => BLOCKED_SECS,
        _ => return None,
    };
    let asked = retry_after.and_then(|v| v.trim().parse::<u64>().ok());
    Some(asked.unwrap_or(default).clamp(1, MAX_BACK_OFF_SECS))
}

pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

#[derive(Clone, Default, Debug, PartialEq, Eq)]
pub struct Validators {
    pub etag: Option<String>,
    pub last_modified: Option<String>,
}

pub struct Cached {
    pub bytes: Vec<u8>,
    pub until: u64,
    pub validators: Validators,
}

fn take<'a>(raw: &mut &'a [u8], n: usize) -> Option<&'a [u8]> {
    let (head, rest) = raw.split_at_checked(n)?;
    *raw = rest;
    Some(head)
}

fn take_text(raw: &mut &[u8]) -> Option<Option<String>> {
    let len = u16::from_le_bytes(take(raw, 2)?.try_into().ok()?);
    let text = std::str::from_utf8(take(raw, usize::from(len))?).ok()?;
    Some((!text.is_empty()).then(|| text.to_owned()))
}

pub fn read_cached(dir: &Path, id: TileId) -> Option<Cached> {
    let raw = std::fs::read(id.file(dir)).ok()?;
    let mut rest = raw.as_slice();
    if take(&mut rest, MAGIC.len())? != MAGIC {
        return None;
    }
    let until = u64::from_le_bytes(take(&mut rest, 8)?.try_into().ok()?);
    let etag = take_text(&mut rest)?;
    let last_modified = take_text(&mut rest)?;
    Some(Cached {
        bytes: rest.to_vec(),
        until,
        validators: Validators {
            etag,
            last_modified,
        },
    })
}

fn put_text(raw: &mut Vec<u8>, text: Option<&str>) {
    let text = text
        .filter(|t| t.len() <= usize::from(u16::MAX))
        .unwrap_or("");
    raw.extend_from_slice(&(text.len() as u16).to_le_bytes());
    raw.extend_from_slice(text.as_bytes());
}

static TMP_SEQ: AtomicU64 = AtomicU64::new(0);

pub fn write_cached(
    dir: &Path,
    id: TileId,
    bytes: &[u8],
    until: u64,
    validators: &Validators,
) -> std::io::Result<()> {
    let path = id.file(dir);
    let parent = path.parent().ok_or(std::io::ErrorKind::InvalidInput)?;
    std::fs::create_dir_all(parent)?;
    let tmp = parent.join(format!(
        ".{}.{}.{}.tmp",
        id.y,
        std::process::id(),
        TMP_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    let mut raw = Vec::with_capacity(64 + bytes.len());
    raw.extend_from_slice(MAGIC);
    raw.extend_from_slice(&until.to_le_bytes());
    put_text(&mut raw, validators.etag.as_deref());
    put_text(&mut raw, validators.last_modified.as_deref());
    raw.extend_from_slice(bytes);
    std::fs::write(&tmp, raw)?;
    std::fs::rename(&tmp, &path).inspect_err(|_| {
        let _ = std::fs::remove_file(&tmp);
    })
}

fn tile_files(dir: &Path) -> Vec<(SystemTime, u64, PathBuf)> {
    let mut out = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&d) else {
            continue;
        };
        for e in entries.flatten() {
            let Ok(meta) = e.metadata() else { continue };
            if meta.is_dir() {
                stack.push(e.path());
            } else {
                out.push((meta.modified().unwrap_or(UNIX_EPOCH), meta.len(), e.path()));
            }
        }
    }
    out
}

pub fn sweep(dir: &Path, cap: u64) -> u64 {
    let mut files = tile_files(dir);
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    if total <= cap {
        return 0;
    }
    files.sort();
    let target = (cap as f64 * SWEEP_TARGET) as u64;
    let mut freed = 0;
    for (_, len, path) in files {
        if total <= target {
            break;
        }
        if std::fs::remove_file(&path).is_ok() {
            total -= len;
            freed += len;
        }
    }
    freed
}

pub enum Fetched {
    Tile {
        bytes: Vec<u8>,
        cache_control: Option<String>,
        validators: Validators,
    },
    NotModified {
        cache_control: Option<String>,
    },
    Refused {
        wait_secs: u64,
    },
}

pub type FetchFuture = Pin<Box<dyn Future<Output = Result<Fetched, String>> + Send>>;
pub type Fetch = Arc<dyn Fn(TileId, Validators) -> FetchFuture + Send + Sync>;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Miss {
    Unwanted,
    Failed(String),
}

pub type Answer = Result<Arc<Vec<u8>>, Miss>;

#[derive(Clone)]
struct Interest {
    owner: Option<String>,
    since: u64,
}

#[derive(Default)]
struct Waiting {
    interests: Vec<Interest>,
    senders: Vec<oneshot::Sender<Answer>>,
}

#[derive(Default)]
struct Want {
    generation: u64,
    tiles: HashSet<TileId>,
}

pub struct OsmTiles {
    dir: Option<PathBuf>,
    cap: u64,
    fetch: Fetch,
    slots: Semaphore,
    waiting: Mutex<HashMap<TileId, Waiting>>,
    wants: Mutex<HashMap<String, Want>>,
    writes: AtomicU64,
    sweeping: Arc<AtomicBool>,
    paused_until: AtomicU64,
    now: fn() -> u64,
}

fn stale_or(cached: Option<Cached>, why: String) -> Answer {
    cached.map(|c| Arc::new(c.bytes)).ok_or(Miss::Failed(why))
}

impl OsmTiles {
    pub fn new(dir: Option<PathBuf>, cap: u64, fetch: Fetch, now: fn() -> u64) -> Arc<Self> {
        Arc::new(Self {
            dir,
            cap,
            fetch,
            slots: Semaphore::new(MAX_DOWNLOADS),
            waiting: Mutex::new(HashMap::new()),
            wants: Mutex::new(HashMap::new()),
            writes: AtomicU64::new(0),
            sweeping: Arc::new(AtomicBool::new(false)),
            paused_until: AtomicU64::new(0),
            now,
        })
    }

    pub fn clear(&self) -> u64 {
        let Some(dir) = &self.dir else { return 0 };
        tile_files(dir)
            .into_iter()
            .filter(|(_, _, p)| std::fs::remove_file(p).is_ok())
            .map(|(_, len, _)| len)
            .sum()
    }

    pub fn want(&self, owner: &str, tiles: &[[u32; 3]]) -> Result<(), String> {
        if !valid_owner(owner) {
            return Err("bad map name".into());
        }
        let tiles = tiles
            .iter()
            .take(MAX_WANTED)
            .filter_map(|&[z, x, y]| TileId::new(z, x, y))
            .collect();
        let mut wants = self.wants.lock().unwrap();
        let want = wants.entry(owner.to_owned()).or_default();
        want.generation += 1;
        want.tiles = tiles;
        Ok(())
    }

    fn interest(&self, owner: Option<&str>) -> Interest {
        let since = owner
            .and_then(|o| self.wants.lock().unwrap().get(o).map(|w| w.generation))
            .unwrap_or(0);
        Interest {
            owner: owner.map(str::to_owned),
            since,
        }
    }

    fn wanted(&self, id: TileId) -> bool {
        let interests = self
            .waiting
            .lock()
            .unwrap()
            .get(&id)
            .map(|w| w.interests.clone())
            .unwrap_or_default();
        let wants = self.wants.lock().unwrap();
        interests.iter().any(|i| match &i.owner {
            None => true,
            Some(o) => wants
                .get(o)
                .is_none_or(|w| w.generation == i.since || w.tiles.contains(&id)),
        })
    }

    async fn read(&self, id: TileId) -> Option<Cached> {
        let dir = self.dir.clone()?;
        tokio::task::spawn_blocking(move || read_cached(&dir, id))
            .await
            .ok()
            .flatten()
    }

    async fn store(&self, id: TileId, bytes: Arc<Vec<u8>>, until: u64, validators: Validators) {
        let Some(dir) = self.dir.clone() else { return };
        let sweep_now =
            self.writes.fetch_add(1, Ordering::Relaxed) % SWEEP_EVERY == SWEEP_EVERY - 1;
        let write_dir = dir.clone();
        let _ = tokio::task::spawn_blocking(move || {
            write_cached(&write_dir, id, &bytes, until, &validators)
        })
        .await;
        if sweep_now && !self.sweeping.swap(true, Ordering::AcqRel) {
            let sweeping = self.sweeping.clone();
            let cap = self.cap;
            tokio::task::spawn_blocking(move || {
                sweep(&dir, cap);
                sweeping.store(false, Ordering::Release);
            });
        }
    }

    pub async fn get(self: &Arc<Self>, id: TileId, owner: Option<&str>) -> Answer {
        let interest = self.interest(owner);
        if let Some(c) = self.read(id).await
            && c.until > (self.now)()
        {
            return Ok(Arc::new(c.bytes));
        }
        let rx = {
            let mut waiting = self.waiting.lock().unwrap();
            let entry = waiting.entry(id).or_default();
            entry.interests.push(interest);
            (entry.interests.len() > 1).then(|| {
                let (tx, rx) = oneshot::channel();
                entry.senders.push(tx);
                rx
            })
        };
        if let Some(rx) = rx {
            return rx
                .await
                .unwrap_or_else(|_| Err(Miss::Failed("map tile download stopped".into())));
        }
        let answer = self.lead(id).await;
        let followers = self
            .waiting
            .lock()
            .unwrap()
            .remove(&id)
            .map(|w| w.senders)
            .unwrap_or_default();
        for tx in followers {
            let _ = tx.send(answer.clone());
        }
        answer
    }

    async fn lead(self: &Arc<Self>, id: TileId) -> Answer {
        let cached = self.read(id).await;
        if let Some(c) = &cached
            && c.until > (self.now)()
        {
            return Ok(Arc::new(c.bytes.clone()));
        }
        let Ok(_permit) = self.slots.acquire().await else {
            return Err(Miss::Failed("map tiles are shutting down".into()));
        };
        if !self.wanted(id) {
            return Err(Miss::Unwanted);
        }
        let now = (self.now)();
        if self.paused_until.load(Ordering::Relaxed) > now {
            return stale_or(cached, "openstreetmap.org asked to wait".into());
        }
        let validators = cached
            .as_ref()
            .map(|c| c.validators.clone())
            .unwrap_or_default();
        match (self.fetch)(id, validators).await {
            Ok(Fetched::Tile {
                bytes,
                cache_control,
                validators,
            }) => {
                let bytes = Arc::new(bytes);
                let until = keep_until(now, cache_control.as_deref());
                self.store(id, bytes.clone(), until, validators).await;
                Ok(bytes)
            }
            Ok(Fetched::NotModified { cache_control }) => {
                let Some(c) = cached else {
                    return Err(Miss::Failed("openstreetmap.org answered 304".into()));
                };
                let bytes = Arc::new(c.bytes);
                let until = keep_until(now, cache_control.as_deref());
                self.store(id, bytes.clone(), until, c.validators).await;
                Ok(bytes)
            }
            Ok(Fetched::Refused { wait_secs }) => {
                self.paused_until
                    .fetch_max(now + wait_secs, Ordering::Relaxed);
                stale_or(cached, "openstreetmap.org asked to wait".into())
            }
            Err(e) => stale_or(cached, e),
        }
    }
}

fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .user_agent(USER_AGENT)
            .build()
            .expect("HTTP client")
    })
}

fn header(res: &reqwest::Response, name: &str) -> Option<String> {
    res.headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned)
}

pub fn download_from_osm(id: TileId, known: Validators) -> FetchFuture {
    Box::pin(async move {
        let mut req = client().get(id.url());
        if let Some(etag) = &known.etag {
            req = req.header("If-None-Match", etag);
        }
        if let Some(lm) = &known.last_modified {
            req = req.header("If-Modified-Since", lm);
        }
        let res = req.send().await.map_err(|e| e.to_string())?;
        let status = res.status();
        let cache_control = header(&res, "cache-control");
        if status == reqwest::StatusCode::NOT_MODIFIED {
            return Ok(Fetched::NotModified { cache_control });
        }
        if let Some(wait_secs) = back_off(status.as_u16(), header(&res, "retry-after").as_deref()) {
            return Ok(Fetched::Refused { wait_secs });
        }
        if !status.is_success() {
            return Err(format!("openstreetmap.org answered {status}"));
        }
        let validators = Validators {
            etag: header(&res, "etag"),
            last_modified: header(&res, "last-modified"),
        };
        let bytes = res.bytes().await.map_err(|e| e.to_string())?.to_vec();
        Ok(Fetched::Tile {
            bytes,
            cache_control,
            validators,
        })
    })
}

pub fn default_dir() -> Option<PathBuf> {
    crate::tiles::disk::standard_root().map(|r| r.with_file_name("map-tiles"))
}

pub fn open() -> Arc<OsmTiles> {
    let dir = default_dir();
    if let Some(d) = dir.clone() {
        std::thread::spawn(move || sweep(&d, DEFAULT_CAP_BYTES));
    }
    OsmTiles::new(
        dir,
        DEFAULT_CAP_BYTES,
        Arc::new(download_from_osm),
        now_secs,
    )
}

fn plain(status: StatusCode, msg: String) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .header("Cache-Control", "no-store")
        .header("Access-Control-Allow-Origin", "*")
        .body(msg.into_bytes())
        .unwrap()
}

pub fn handle(
    tiles: Arc<OsmTiles>,
    uri_path: &str,
    query: Option<&str>,
    respond: impl FnOnce(Response<Vec<u8>>) + Send + 'static,
) {
    let id = match parse(uri_path) {
        Ok(id) => id,
        Err(e) => return respond(plain(StatusCode::BAD_REQUEST, e)),
    };
    let owner = owner(query);
    tauri::async_runtime::spawn(async move {
        let r = match tiles.get(id, owner.as_deref()).await {
            Ok(bytes) => Response::builder()
                .status(StatusCode::OK)
                .header("Content-Type", "image/png")
                .header("Cache-Control", format!("max-age={BROWSER_KEEP_SECS}"))
                .header("Access-Control-Allow-Origin", "*")
                .body(bytes.as_ref().clone())
                .unwrap(),
            Err(Miss::Unwanted) => plain(StatusCode::NO_CONTENT, String::new()),
            Err(Miss::Failed(e)) => plain(StatusCode::BAD_GATEWAY, e),
        };
        respond(r);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lpview-osm-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }

    const T: TileId = TileId { z: 3, x: 4, y: 5 };
    const NONE: Validators = Validators {
        etag: None,
        last_modified: None,
    };

    #[test]
    fn parses_tile_paths_and_map_names() {
        assert!(is_osm_url("/osm/1/0/0.png") && !is_osm_url("/thumb"));
        assert_eq!(parse("/osm/3/4/5.png"), Ok(T));
        assert_eq!(T.url(), "https://tile.openstreetmap.org/3/4/5.png");
        for bad in [
            "/osm/3/8/5.png",
            "/osm/20/0/0.png",
            "/osm/300/0/0.png",
            "/osm/3/4.png",
            "/osm/3/4/5",
            "/osm/a/b/c.png",
            "/osm/3/4/5/6.png",
        ] {
            assert!(parse(bad).is_err(), "{bad}");
        }
        assert_eq!(owner(Some("map=library")), Some("library".into()));
        assert_eq!(owner(Some("x=1&map=picker")), Some("picker".into()));
        for bad in [
            None,
            Some(""),
            Some("map="),
            Some("map=Lib"),
            Some("map=a/b"),
            Some("map=aaaaaaaaaaaaaaaaa"),
        ] {
            assert_eq!(owner(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn keeps_tiles_a_week_at_least_and_backs_off_when_refused() {
        assert_eq!(
            max_age(Some("public, max-age=604800, stale-while-revalidate=1")),
            Some(604_800)
        );
        assert_eq!(max_age(Some("no-store")), None);
        assert_eq!(keep_until(100, Some("max-age=60")), 100 + MIN_KEEP_SECS);
        assert_eq!(keep_until(100, None), 100 + MIN_KEEP_SECS);
        assert_eq!(keep_until(100, Some("max-age=2000000")), 2_000_100);
        assert_eq!(back_off(429, None), Some(SLOW_DOWN_SECS));
        assert_eq!(back_off(429, Some("120")), Some(120));
        assert_eq!(back_off(418, None), Some(BLOCKED_SECS));
        assert_eq!(back_off(403, Some("99999999")), Some(MAX_BACK_OFF_SECS));
        assert_eq!(back_off(500, None), None);
        assert_eq!(back_off(200, Some("5")), None);
    }

    #[test]
    fn caches_on_disk_with_validators_and_sweeps_the_oldest() {
        let dir = temp_dir("disk");
        let v = Validators {
            etag: Some("\"abc\"".into()),
            last_modified: Some("Tue, 01 Dec 2026 10:00:00 GMT".into()),
        };
        write_cached(&dir, T, b"png", 42, &v).unwrap();
        let c = read_cached(&dir, T).unwrap();
        assert_eq!(
            (c.bytes.as_slice(), c.until, c.validators),
            (&b"png"[..], 42, v)
        );
        write_cached(&dir, T, b"", 7, &NONE).unwrap();
        let c = read_cached(&dir, T).unwrap();
        assert_eq!((c.bytes.len(), c.until, c.validators), (0, 7, NONE));
        assert!(read_cached(&dir, TileId { z: 3, x: 4, y: 6 }).is_none());
        std::fs::write(T.file(&dir), b"old format").unwrap();
        assert!(read_cached(&dir, T).is_none());
        for y in 0..8 {
            write_cached(&dir, TileId { z: 4, x: 0, y }, &[0u8; 80], 1, &NONE).unwrap();
        }
        assert!(sweep(&dir, 500) > 0);
        assert!(tile_files(&dir).iter().map(|f| f.1).sum::<u64>() <= 450);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[derive(Clone, Copy, PartialEq)]
    enum Mode {
        Ok,
        Offline,
        Revalidate,
        Refuse,
    }

    struct Counter {
        calls: AtomicUsize,
        live: AtomicUsize,
        most: AtomicUsize,
        asked: Mutex<Vec<(TileId, Validators)>>,
    }

    fn counting(mode: Mode, delay_ms: u64) -> (Arc<Counter>, Fetch) {
        let c = Arc::new(Counter {
            calls: AtomicUsize::new(0),
            live: AtomicUsize::new(0),
            most: AtomicUsize::new(0),
            asked: Mutex::new(Vec::new()),
        });
        let held = c.clone();
        let fetch: Fetch = Arc::new(move |id: TileId, known: Validators| {
            let c = held.clone();
            Box::pin(async move {
                c.calls.fetch_add(1, Ordering::SeqCst);
                c.asked.lock().unwrap().push((id, known.clone()));
                let now = c.live.fetch_add(1, Ordering::SeqCst) + 1;
                c.most.fetch_max(now, Ordering::SeqCst);
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                c.live.fetch_sub(1, Ordering::SeqCst);
                match mode {
                    Mode::Offline => Err("offline".into()),
                    Mode::Refuse => Ok(Fetched::Refused { wait_secs: 60 }),
                    Mode::Revalidate if known.etag.is_some() => Ok(Fetched::NotModified {
                        cache_control: Some("max-age=10".into()),
                    }),
                    _ => Ok(Fetched::Tile {
                        bytes: vec![id.y as u8],
                        cache_control: Some("max-age=10".into()),
                        validators: Validators {
                            etag: Some(format!("\"{}\"", id.y)),
                            last_modified: None,
                        },
                    }),
                }
            })
        });
        (c, fetch)
    }

    fn at_1000() -> u64 {
        1000
    }

    fn a_month_later() -> u64 {
        1000 + 30 * 24 * 3600
    }

    #[tokio::test]
    async fn asks_once_per_tile_and_two_at_a_time() {
        let dir = temp_dir("coalesce");
        let (c, fetch) = counting(Mode::Ok, 20);
        let tiles = OsmTiles::new(Some(dir.clone()), DEFAULT_CAP_BYTES, fetch, at_1000);
        let same = (0..3).map(|_| {
            let t = tiles.clone();
            tokio::spawn(async move { t.get(T, None).await })
        });
        let others = (0..5).map(|y| {
            let t = tiles.clone();
            tokio::spawn(async move { t.get(TileId { z: 4, x: 1, y }, Some("library")).await })
        });
        for h in same.chain(others).collect::<Vec<_>>() {
            assert!(h.await.unwrap().is_ok());
        }
        assert_eq!(c.calls.load(Ordering::SeqCst), 6);
        assert!(c.most.load(Ordering::SeqCst) <= MAX_DOWNLOADS);
        assert_eq!(tiles.get(T, None).await.unwrap().as_slice(), &[5]);
        assert_eq!(c.calls.load(Ordering::SeqCst), 6);
        assert_eq!(read_cached(&dir, T).unwrap().until, 1000 + MIN_KEEP_SECS);
        assert!(tiles.clear() > 0);
        assert!(read_cached(&dir, T).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn drops_tiles_the_map_moved_away_from_before_downloading() {
        let (c, fetch) = counting(Mode::Ok, 50);
        let tiles = OsmTiles::new(None, DEFAULT_CAP_BYTES, fetch, at_1000);
        tiles.want("library", &[[4, 0, 0], [4, 0, 1]]).unwrap();
        let ask = |y: u32, owner: Option<&'static str>| {
            let t = tiles.clone();
            tokio::spawn(async move { t.get(TileId { z: 4, x: 0, y }, owner).await })
        };
        let busy = [ask(0, Some("library")), ask(1, Some("library"))];
        tokio::time::sleep(Duration::from_millis(10)).await;
        let left = ask(2, Some("library"));
        let kept = ask(3, Some("library"));
        let unowned = ask(4, None);
        let other_map = ask(5, Some("picker"));
        tokio::time::sleep(Duration::from_millis(10)).await;
        let shared = ask(2, None);
        tokio::time::sleep(Duration::from_millis(10)).await;
        tiles.want("library", &[[4, 0, 3], [99, 0, 0]]).unwrap();
        for h in busy {
            assert!(h.await.unwrap().is_ok());
        }
        assert!(
            left.await.unwrap().is_ok(),
            "a request with no map keeps the tile wanted"
        );
        assert!(shared.await.unwrap().is_ok());
        assert!(kept.await.unwrap().is_ok());
        assert!(unowned.await.unwrap().is_ok());
        assert!(other_map.await.unwrap().is_ok());
        let busy = [ask(7, None), ask(8, None)];
        tokio::time::sleep(Duration::from_millis(10)).await;
        let dropped = ask(6, Some("library"));
        let late = ask(9, Some("library"));
        tokio::time::sleep(Duration::from_millis(10)).await;
        tiles.want("library", &[[4, 0, 9]]).unwrap();
        for h in busy {
            assert!(h.await.unwrap().is_ok());
        }
        assert_eq!(dropped.await.unwrap(), Err(Miss::Unwanted));
        assert!(late.await.unwrap().is_ok());
        let asked: Vec<u32> = c.asked.lock().unwrap().iter().map(|(id, _)| id.y).collect();
        assert!(!asked.contains(&6), "{asked:?}");
        assert_eq!(c.calls.load(Ordering::SeqCst), 9);
        assert!(tiles.want("Bad Name", &[]).is_err());
    }

    #[tokio::test]
    async fn a_new_leader_reads_the_tile_its_predecessor_just_wrote() {
        let dir = temp_dir("reread");
        let (c, fetch) = counting(Mode::Offline, 1);
        let tiles = OsmTiles::new(Some(dir.clone()), DEFAULT_CAP_BYTES, fetch, at_1000);
        tiles
            .waiting
            .lock()
            .unwrap()
            .entry(T)
            .or_default()
            .interests
            .push(Interest {
                owner: None,
                since: 0,
            });
        write_cached(&dir, T, b"fresh", 5000, &NONE).unwrap();
        assert_eq!(tiles.lead(T).await.unwrap().as_slice(), b"fresh");
        assert_eq!(c.calls.load(Ordering::SeqCst), 0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn serves_a_stale_tile_when_offline() {
        let dir = temp_dir("stale");
        write_cached(&dir, T, b"old", 1, &NONE).unwrap();
        let (c, fetch) = counting(Mode::Offline, 1);
        let tiles = OsmTiles::new(Some(dir.clone()), DEFAULT_CAP_BYTES, fetch, a_month_later);
        assert_eq!(tiles.get(T, None).await.unwrap().as_slice(), b"old");
        assert_eq!(c.calls.load(Ordering::SeqCst), 1);
        assert!(matches!(
            tiles.get(TileId { z: 1, x: 0, y: 0 }, None).await,
            Err(Miss::Failed(_))
        ));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn revalidates_a_stale_tile_with_its_etag() {
        let dir = temp_dir("revalidate");
        let v = Validators {
            etag: Some("\"v1\"".into()),
            last_modified: None,
        };
        write_cached(&dir, T, b"old", 1, &v).unwrap();
        let (c, fetch) = counting(Mode::Revalidate, 1);
        let tiles = OsmTiles::new(Some(dir.clone()), DEFAULT_CAP_BYTES, fetch, a_month_later);
        assert_eq!(tiles.get(T, None).await.unwrap().as_slice(), b"old");
        assert_eq!(c.asked.lock().unwrap()[0], (T, v.clone()));
        let c2 = read_cached(&dir, T).unwrap();
        assert_eq!(
            (c2.until, c2.validators),
            (a_month_later() + MIN_KEEP_SECS, v)
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn stops_asking_while_openstreetmap_says_wait() {
        let dir = temp_dir("refused");
        write_cached(&dir, T, b"old", 1, &NONE).unwrap();
        let (c, fetch) = counting(Mode::Refuse, 1);
        let tiles = OsmTiles::new(Some(dir.clone()), DEFAULT_CAP_BYTES, fetch, a_month_later);
        assert_eq!(tiles.get(T, None).await.unwrap().as_slice(), b"old");
        assert!(matches!(
            tiles.get(TileId { z: 1, x: 0, y: 0 }, None).await,
            Err(Miss::Failed(_))
        ));
        assert_eq!(c.calls.load(Ordering::SeqCst), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
