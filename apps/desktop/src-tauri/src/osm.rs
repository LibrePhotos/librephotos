use std::collections::HashMap;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::sync::atomic::{AtomicU64, Ordering};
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
const SWEEP_EVERY: u64 = 200;
const SWEEP_TARGET: f64 = 0.9;
const BROWSER_KEEP_SECS: u64 = 24 * 3600;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct TileId {
    pub z: u8,
    pub x: u32,
    pub y: u32,
}

impl TileId {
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
    let z: u8 = z.parse().map_err(|_| "bad zoom")?;
    let x: u32 = x.parse().map_err(|_| "bad x")?;
    let y: u32 = y.parse().map_err(|_| "bad y")?;
    if z > MAX_ZOOM || u64::from(x) >= 1u64 << z || u64::from(y) >= 1u64 << z {
        return Err("tile outside the map".into());
    }
    Ok(TileId { z, x, y })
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

pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

pub struct Cached {
    pub bytes: Vec<u8>,
    pub until: u64,
}

pub fn read_cached(dir: &Path, id: TileId) -> Option<Cached> {
    let raw = std::fs::read(id.file(dir)).ok()?;
    let head: [u8; 8] = raw.get(..8)?.try_into().ok()?;
    Some(Cached {
        until: u64::from_le_bytes(head),
        bytes: raw[8..].to_vec(),
    })
}

static TMP_SEQ: AtomicU64 = AtomicU64::new(0);

pub fn write_cached(dir: &Path, id: TileId, bytes: &[u8], until: u64) -> std::io::Result<()> {
    let path = id.file(dir);
    let parent = path.parent().ok_or(std::io::ErrorKind::InvalidInput)?;
    std::fs::create_dir_all(parent)?;
    let tmp = parent.join(format!(
        ".{}.{}.{}.tmp",
        id.y,
        std::process::id(),
        TMP_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    let mut raw = Vec::with_capacity(8 + bytes.len());
    raw.extend_from_slice(&until.to_le_bytes());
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

pub struct Fetched {
    pub bytes: Vec<u8>,
    pub cache_control: Option<String>,
}

pub type FetchFuture = Pin<Box<dyn Future<Output = Result<Fetched, String>> + Send>>;
pub type Fetch = Arc<dyn Fn(TileId) -> FetchFuture + Send + Sync>;

type Answer = Result<Arc<Vec<u8>>, String>;

pub struct OsmTiles {
    dir: Option<PathBuf>,
    cap: u64,
    fetch: Fetch,
    slots: Semaphore,
    waiting: Mutex<HashMap<TileId, Vec<oneshot::Sender<Answer>>>>,
    writes: AtomicU64,
    now: fn() -> u64,
}

impl OsmTiles {
    pub fn new(dir: Option<PathBuf>, cap: u64, fetch: Fetch, now: fn() -> u64) -> Arc<Self> {
        Arc::new(Self {
            dir,
            cap,
            fetch,
            slots: Semaphore::new(MAX_DOWNLOADS),
            waiting: Mutex::new(HashMap::new()),
            writes: AtomicU64::new(0),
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

    pub async fn get(self: &Arc<Self>, id: TileId) -> Answer {
        let cached = self.dir.as_deref().and_then(|d| read_cached(d, id));
        if let Some(c) = &cached
            && c.until > (self.now)()
        {
            return Ok(Arc::new(c.bytes.clone()));
        }
        let rx = {
            let mut waiting = self.waiting.lock().unwrap();
            match waiting.get_mut(&id) {
                Some(list) => {
                    let (tx, rx) = oneshot::channel();
                    list.push(tx);
                    Some(rx)
                }
                None => {
                    waiting.insert(id, Vec::new());
                    None
                }
            }
        };
        if let Some(rx) = rx {
            return rx
                .await
                .unwrap_or_else(|_| Err("map tile download stopped".into()));
        }
        let answer = self.download(id, cached).await;
        let followers = self.waiting.lock().unwrap().remove(&id).unwrap_or_default();
        for tx in followers {
            let _ = tx.send(answer.clone());
        }
        answer
    }

    async fn download(self: &Arc<Self>, id: TileId, stale: Option<Cached>) -> Answer {
        let fetched = match self.slots.acquire().await {
            Ok(_permit) => (self.fetch)(id).await,
            Err(_) => Err("map tiles are shutting down".into()),
        };
        match fetched {
            Ok(f) => {
                let until = keep_until((self.now)(), f.cache_control.as_deref());
                if let Some(dir) = &self.dir {
                    let _ = write_cached(dir, id, &f.bytes, until);
                    if self.writes.fetch_add(1, Ordering::Relaxed) % SWEEP_EVERY == SWEEP_EVERY - 1
                    {
                        sweep(dir, self.cap);
                    }
                }
                Ok(Arc::new(f.bytes))
            }
            Err(e) => match stale {
                Some(c) => Ok(Arc::new(c.bytes)),
                None => Err(e),
            },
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

pub fn download_from_osm(id: TileId) -> FetchFuture {
    Box::pin(async move {
        let res = client()
            .get(id.url())
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let status = res.status();
        if !status.is_success() {
            return Err(format!("openstreetmap.org answered {status}"));
        }
        let cache_control = res
            .headers()
            .get("cache-control")
            .and_then(|v| v.to_str().ok())
            .map(str::to_owned);
        let bytes = res.bytes().await.map_err(|e| e.to_string())?.to_vec();
        Ok(Fetched {
            bytes,
            cache_control,
        })
    })
}

pub fn default_dir() -> Option<PathBuf> {
    crate::tiles::disk::default_root().map(|r| r.with_file_name("map-tiles"))
}

pub fn open() -> Arc<OsmTiles> {
    OsmTiles::new(
        default_dir(),
        DEFAULT_CAP_BYTES,
        Arc::new(download_from_osm),
        now_secs,
    )
}

fn plain(status: StatusCode, msg: String) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .header("Access-Control-Allow-Origin", "*")
        .body(msg.into_bytes())
        .unwrap()
}

pub fn handle(
    tiles: Arc<OsmTiles>,
    uri_path: &str,
    respond: impl FnOnce(Response<Vec<u8>>) + Send + 'static,
) {
    let id = match parse(uri_path) {
        Ok(id) => id,
        Err(e) => return respond(plain(StatusCode::BAD_REQUEST, e)),
    };
    tauri::async_runtime::spawn(async move {
        let r = match tiles.get(id).await {
            Ok(bytes) => Response::builder()
                .status(StatusCode::OK)
                .header("Content-Type", "image/png")
                .header("Cache-Control", format!("max-age={BROWSER_KEEP_SECS}"))
                .header("Access-Control-Allow-Origin", "*")
                .body(bytes.as_ref().clone())
                .unwrap(),
            Err(e) => plain(StatusCode::BAD_GATEWAY, e),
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

    #[test]
    fn parses_tile_paths() {
        assert!(is_osm_url("/osm/1/0/0.png") && !is_osm_url("/thumb"));
        assert_eq!(parse("/osm/3/4/5.png"), Ok(T));
        assert_eq!(T.url(), "https://tile.openstreetmap.org/3/4/5.png");
        for bad in [
            "/osm/3/8/5.png",
            "/osm/20/0/0.png",
            "/osm/3/4.png",
            "/osm/3/4/5",
            "/osm/a/b/c.png",
            "/osm/3/4/5/6.png",
        ] {
            assert!(parse(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn keeps_tiles_a_week_at_least() {
        assert_eq!(
            max_age(Some("public, max-age=604800, stale-while-revalidate=1")),
            Some(604_800)
        );
        assert_eq!(max_age(Some("no-store")), None);
        assert_eq!(keep_until(100, Some("max-age=60")), 100 + MIN_KEEP_SECS);
        assert_eq!(keep_until(100, None), 100 + MIN_KEEP_SECS);
        assert_eq!(keep_until(100, Some("max-age=2000000")), 2_000_100);
    }

    #[test]
    fn caches_on_disk_and_sweeps_the_oldest() {
        let dir = temp_dir("disk");
        write_cached(&dir, T, b"png", 42).unwrap();
        let c = read_cached(&dir, T).unwrap();
        assert_eq!((c.bytes.as_slice(), c.until), (&b"png"[..], 42));
        assert!(read_cached(&dir, TileId { z: 3, x: 4, y: 6 }).is_none());
        for y in 0..8 {
            write_cached(&dir, TileId { z: 4, x: 0, y }, &[0u8; 92], 1).unwrap();
        }
        assert!(sweep(&dir, 500) > 0);
        assert!(tile_files(&dir).iter().map(|f| f.1).sum::<u64>() <= 450);
        let _ = std::fs::remove_dir_all(&dir);
    }

    struct Counter {
        calls: AtomicUsize,
        live: AtomicUsize,
        most: AtomicUsize,
    }

    fn counting(fail: bool) -> (Arc<Counter>, Fetch) {
        let c = Arc::new(Counter {
            calls: AtomicUsize::new(0),
            live: AtomicUsize::new(0),
            most: AtomicUsize::new(0),
        });
        let held = c.clone();
        let fetch: Fetch = Arc::new(move |id: TileId| {
            let c = held.clone();
            Box::pin(async move {
                c.calls.fetch_add(1, Ordering::SeqCst);
                let now = c.live.fetch_add(1, Ordering::SeqCst) + 1;
                c.most.fetch_max(now, Ordering::SeqCst);
                tokio::time::sleep(Duration::from_millis(20)).await;
                c.live.fetch_sub(1, Ordering::SeqCst);
                if fail {
                    Err("offline".into())
                } else {
                    Ok(Fetched {
                        bytes: vec![id.y as u8],
                        cache_control: Some("max-age=10".into()),
                    })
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
        let (c, fetch) = counting(false);
        let tiles = OsmTiles::new(Some(dir.clone()), DEFAULT_CAP_BYTES, fetch, at_1000);
        let same = (0..3).map(|_| {
            let t = tiles.clone();
            tokio::spawn(async move { t.get(T).await })
        });
        let others = (0..5).map(|y| {
            let t = tiles.clone();
            tokio::spawn(async move { t.get(TileId { z: 4, x: 1, y }).await })
        });
        for h in same.chain(others).collect::<Vec<_>>() {
            assert!(h.await.unwrap().is_ok());
        }
        assert_eq!(c.calls.load(Ordering::SeqCst), 6);
        assert!(c.most.load(Ordering::SeqCst) <= MAX_DOWNLOADS);
        assert_eq!(tiles.get(T).await.unwrap().as_slice(), &[5]);
        assert_eq!(c.calls.load(Ordering::SeqCst), 6);
        assert_eq!(read_cached(&dir, T).unwrap().until, 1000 + MIN_KEEP_SECS);
        assert!(tiles.clear() > 0);
        assert!(read_cached(&dir, T).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn serves_a_stale_tile_when_offline() {
        let dir = temp_dir("stale");
        write_cached(&dir, T, b"old", 1).unwrap();
        let (c, fetch) = counting(true);
        let tiles = OsmTiles::new(Some(dir.clone()), DEFAULT_CAP_BYTES, fetch, a_month_later);
        assert_eq!(tiles.get(T).await.unwrap().as_slice(), b"old");
        assert_eq!(c.calls.load(Ordering::SeqCst), 1);
        assert!(tiles.get(TileId { z: 1, x: 0, y: 0 }).await.is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
