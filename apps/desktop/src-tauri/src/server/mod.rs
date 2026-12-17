pub mod auth;
pub mod backup;
pub mod download;
pub mod http;
pub mod sso;

const SSO_CONFIG_PATH: &str = "/api/auth/sso/config/";
const UNSAVED_SIGN_IN: &str = "The sign-in couldn't be saved in the system keychain. The app may ask you to sign in again the next time it starts.";
const UNSAVED_SIGN_IN_DE: &str = "Die Anmeldung konnte nicht im Schlüsselbund des Systems gespeichert werden. Die App fragt beim nächsten Start vielleicht erneut nach deiner Anmeldung.";
const UNSAVED_SIGN_IN_FR: &str = "La connexion n’a pas pu être enregistrée dans le trousseau du système. L’application vous demandera peut-être de vous reconnecter au prochain démarrage.";

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use auth::SecretStore;

#[derive(Serialize, Deserialize, Debug, Clone, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub url: Option<String>,
    pub username: Option<String>,
    pub user_id: Option<i64>,
    pub backup: bool,
    pub paused: bool,
}

#[derive(Serialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ServerState {
    pub connected: bool,
    pub url: Option<String>,
    pub username: Option<String>,
    pub user_id: Option<i64>,
    pub backup: bool,
    pub paused: bool,
    pub error: Option<String>,
}

#[derive(Serialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub url: Option<String>,
    pub username: Option<String>,
    pub user_id: Option<i64>,
    pub refresh: Option<String>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Rotated {
    pub sent: String,
    pub refresh: String,
    pub access: String,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SignIn {
    pub url: String,
    pub username: String,
    pub user_id: i64,
    pub refresh: String,
    pub access: String,
}

pub type Emit = Box<dyn Fn() + Send + Sync>;

#[derive(Default)]
struct Tokens {
    access: Option<String>,
    refresh: Option<String>,
}

struct MediaSession {
    url: String,
    user_id: Option<i64>,
    access: Option<String>,
}

pub struct Server {
    data_dir: PathBuf,
    secrets: Box<dyn SecretStore>,
    pub(crate) http: reqwest::Client,
    settings: Mutex<Settings>,
    tokens: Mutex<Tokens>,
    keychain: Mutex<()>,
    signing_in: Mutex<Option<String>>,
    probing: Mutex<Option<String>>,
    error: Mutex<Option<String>>,
    pub(crate) requests: http::InFlight,
    original_turn: AtomicU64,
    converting: Mutex<HashSet<String>>,
    refreshing: tokio::sync::Mutex<Option<(String, Instant)>>,
    pub(crate) sso: sso::Sso,
    emit: Emit,
}

const MEDIA_DIRS: [(&str, &str, &[u8]); 4] = [
    ("square_thumbnails", ".webp", b""),
    ("thumbnails_big", ".webp", b""),
    ("faces", ".jpg", b"_"),
    ("avatars", "", b"_-."),
];

const UNCACHED_DIRS: [&str; 1] = ["avatars"];

pub fn media_path<'a>(base: &str, src: &'a str) -> Option<(&'a str, &'a str)> {
    let rest = src.strip_prefix(base)?.strip_prefix("/media/")?;
    let (dir, file) = rest.split_once('/')?;
    let (dir, ext, extra) = MEDIA_DIRS.iter().find(|(d, _, _)| *d == dir)?;
    let stem = file.strip_suffix(ext).unwrap_or(file);
    let ok = !stem.is_empty()
        && stem.len() <= 80
        && !stem.starts_with('.')
        && !stem.contains("..")
        && stem
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || extra.contains(&c));
    ok.then_some((dir, file))
}

const WEB_PATH_MAX: usize = 512;

pub fn web_page_url(base: &str, path: &str) -> Option<String> {
    let ok = path.starts_with('/')
        && path.len() <= WEB_PATH_MAX
        && !path.contains("..")
        && !path.contains("//")
        && path
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"/-_.~?=&".contains(&c));
    ok.then(|| format!("{}{path}", base.trim_end_matches('/')))
}

pub const ORIGINAL_CHUNK: u64 = 8 * 1024 * 1024;
const ORIGINAL_MAX: u64 = 128 * 1024 * 1024;
const REFRESH_PAUSE: Duration = Duration::from_secs(10);

pub fn original_path<'a>(base: &str, src: &'a str) -> Option<(&'a str, bool)> {
    let file = src.strip_prefix(base)?.strip_prefix("/media/photos/")?;
    let (stem, video) = match file.strip_suffix(".mp4") {
        Some(stem) => (stem, true),
        None => (file, false),
    };
    let ok =
        !stem.is_empty() && stem.len() <= 80 && stem.bytes().all(|c| c.is_ascii_alphanumeric());
    ok.then_some((file, video))
}

pub fn capped_range(asked: Option<&str>) -> String {
    let spec = asked.and_then(|h| h.trim().strip_prefix("bytes="));
    let first = spec
        .and_then(|s| s.split(',').next())
        .and_then(|s| s.trim().split_once('-'));
    let suffix = first
        .filter(|(a, _)| a.is_empty())
        .and_then(|(_, b)| b.parse::<u64>().ok())
        .filter(|n| *n > 0);
    if let Some(n) = suffix {
        return format!("bytes=-{}", n.min(ORIGINAL_CHUNK));
    }
    let start = first.and_then(|(a, b)| Some((a.parse::<u64>().ok()?, b.parse::<u64>().ok())));
    match start {
        Some((start, Some(end))) if end >= start => {
            format!("bytes={start}-{}", end.min(start + ORIGINAL_CHUNK - 1))
        }
        Some((start, _)) => format!("bytes={start}-{}", start + ORIGINAL_CHUNK - 1),
        None => format!("bytes=0-{}", ORIGINAL_CHUNK - 1),
    }
}

#[derive(Debug, PartialEq)]
pub enum Delivery {
    Ranged,
    Whole,
    Converting,
    Unseekable,
}

pub fn video_delivery(status: u16, content_range: bool, length: Option<u64>) -> Delivery {
    match (status == 206 && content_range, length) {
        (true, _) => Delivery::Ranged,
        (false, None) => Delivery::Converting,
        (false, Some(n)) if n <= ORIGINAL_CHUNK => Delivery::Whole,
        (false, Some(_)) => Delivery::Unseekable,
    }
}

#[derive(Debug)]
pub struct Original {
    pub status: u16,
    pub bytes: Vec<u8>,
    pub mime: String,
    pub content_range: Option<String>,
    pub video: bool,
}

fn unsaved(e: String) -> String {
    eprintln!("the sign-in is kept for this session only: {e}");
    crate::texts::tr(UNSAVED_SIGN_IN, UNSAVED_SIGN_IN_DE, UNSAVED_SIGN_IN_FR).into()
}

fn sniff_mime(b: &[u8]) -> &'static str {
    if b.starts_with(&[0xFF, 0xD8]) {
        "image/jpeg"
    } else if b.starts_with(b"\x89PNG") {
        "image/png"
    } else if b.len() > 12 && &b[..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        "image/webp"
    } else if b.len() > 12 && &b[4..8] == b"ftyp" {
        "image/avif"
    } else {
        "application/octet-stream"
    }
}

impl Server {
    pub fn new(data_dir: PathBuf, secrets: Box<dyn SecretStore>, emit: Emit) -> Arc<Server> {
        let settings = std::fs::read(data_dir.join("settings.json"))
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(300))
            .user_agent(concat!("LibrePhotos-Viewer/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("HTTP client");
        let s = Arc::new(Server {
            data_dir,
            secrets,
            http,
            settings: Mutex::new(settings),
            tokens: Mutex::new(Tokens::default()),
            keychain: Mutex::new(()),
            signing_in: Mutex::new(None),
            probing: Mutex::new(None),
            error: Mutex::new(None),
            requests: http::InFlight::default(),
            original_turn: AtomicU64::new(0),
            converting: Mutex::new(HashSet::new()),
            refreshing: tokio::sync::Mutex::new(None),
            sso: sso::Sso::default(),
            emit,
        });
        if let Some(a) = s.account() {
            s.tokens.lock().unwrap().refresh = s.secrets.get(&a);
        }
        s
    }

    pub(crate) fn changed(&self) {
        (self.emit)();
    }

    pub fn settings(&self) -> Settings {
        self.settings.lock().unwrap().clone()
    }

    fn save_settings(&self, f: impl FnOnce(&mut Settings)) -> Result<(), String> {
        let mut s = self.settings.lock().unwrap();
        f(&mut s);
        let _ = std::fs::create_dir_all(&self.data_dir);
        let tmp = self.data_dir.join("settings.json.tmp");
        std::fs::write(
            &tmp,
            serde_json::to_vec_pretty(&*s).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, self.data_dir.join("settings.json")).map_err(|e| e.to_string())
    }

    fn account(&self) -> Option<String> {
        let s = self.settings.lock().unwrap();
        Some(format!("{}|{}", s.url.as_ref()?, s.username.as_ref()?))
    }

    pub fn connected(&self) -> bool {
        let s = self.settings.lock().unwrap();
        s.url.is_some() && s.user_id.is_some() && self.tokens.lock().unwrap().refresh.is_some()
    }

    pub fn user_id(&self) -> Option<i64> {
        self.settings.lock().unwrap().user_id
    }

    pub fn state(&self) -> ServerState {
        let s = self.settings();
        ServerState {
            connected: self.connected(),
            url: s.url,
            username: s.username,
            user_id: s.user_id,
            backup: s.backup,
            paused: s.paused,
            error: self.error.lock().unwrap().clone(),
        }
    }

    pub fn session(&self) -> Session {
        let s = self.settings.lock().unwrap();
        let refresh = self.tokens.lock().unwrap().refresh.clone();
        Session {
            url: s.url.clone(),
            username: s.username.clone(),
            user_id: s.user_id.filter(|_| s.url.is_some() && refresh.is_some()),
            refresh,
        }
    }

    pub fn web_url(&self, path: &str) -> Result<String, String> {
        let base = self
            .settings()
            .url
            .ok_or_else(|| "not connected to a server".to_string())?;
        web_page_url(&base, path).ok_or_else(|| format!("not a page of the web app: {path}"))
    }

    fn media_session(&self) -> Option<MediaSession> {
        let s = self.settings.lock().unwrap();
        let access = self.tokens.lock().unwrap().access.clone();
        Some(MediaSession {
            url: s.url.clone()?,
            user_id: s.user_id,
            access,
        })
    }

    pub fn probe(&self, url: &str) -> Result<String, String> {
        let url = auth::normalize_url(url)?;
        *self.probing.lock().unwrap() = Some(url.clone());
        Ok(url)
    }

    pub fn prepare_sign_in(&self, url: &str) -> Result<String, String> {
        let url = auth::normalize_url(url)?;
        *self.signing_in.lock().unwrap() = Some(url.clone());
        Ok(url)
    }

    fn prepared(&self, url: &str) -> bool {
        self.signing_in.lock().unwrap().as_deref() == Some(url)
            || self.settings().url.as_deref() == Some(url)
    }

    pub fn sso_begin(&self, url: &str) -> Result<sso::SsoFlow, String> {
        if !self.prepared(url) {
            return Err(format!("{url} was not prepared for sign-in"));
        }
        self.sso.begin()
    }

    pub fn sso_start(&self, url: &str, start: &str, state: &str) -> Result<(), String> {
        if !self.prepared(url) || !sso::start_allowed(url, start) {
            return Err(format!("not a single sign-on address of {url}"));
        }
        if !sso::valid_state(state) {
            return Err("not a sign-in state".into());
        }
        Ok(())
    }

    pub fn signed_in(&self, s: SignIn) -> Result<ServerState, String> {
        let _keychain = self.keychain.lock().unwrap();
        if self.signing_in.lock().unwrap().as_deref() != Some(s.url.as_str())
            && self.settings().url.as_deref() != Some(s.url.as_str())
        {
            return Err(format!("{} was not prepared for sign-in", s.url));
        }
        if let Some(old) = self.account() {
            self.secrets.delete(&old);
        }
        *self.tokens.lock().unwrap() = Tokens::default();
        self.save_settings(|st| {
            st.url = Some(s.url.clone());
            st.username = Some(s.username.clone());
            st.user_id = Some(s.user_id);
        })?;
        let saved = self
            .secrets
            .set(&format!("{}|{}", s.url, s.username), &s.refresh);
        *self.tokens.lock().unwrap() = Tokens {
            access: Some(s.access),
            refresh: Some(s.refresh),
        };
        *self.signing_in.lock().unwrap() = None;
        *self.error.lock().unwrap() = saved.err().map(unsaved);
        self.changed();
        Ok(self.state())
    }

    pub fn set_access(&self, token: Option<String>) {
        self.tokens.lock().unwrap().access = token;
    }

    pub fn rotated(&self, r: Rotated) -> Result<bool, String> {
        let _keychain = self.keychain.lock().unwrap();
        if self.tokens.lock().unwrap().refresh.as_deref() != Some(r.sent.as_str()) {
            return Ok(false);
        }
        let account = self.account().ok_or_else(|| "not signed in".to_string())?;
        let saved = self.secrets.set(&account, &r.refresh);
        *self.tokens.lock().unwrap() = Tokens {
            access: Some(r.access),
            refresh: Some(r.refresh),
        };
        drop(_keychain);
        let mut error = self.error.lock().unwrap();
        let before = error.clone();
        match saved {
            Err(e) => *error = Some(unsaved(e)),
            Ok(())
                if error.as_deref().is_some_and(|e| {
                    crate::texts::any_language(
                        e,
                        UNSAVED_SIGN_IN,
                        UNSAVED_SIGN_IN_DE,
                        UNSAVED_SIGN_IN_FR,
                    )
                }) =>
            {
                *error = None
            }
            Ok(()) => {}
        }
        let changed = *error != before;
        drop(error);
        if changed {
            self.changed();
        }
        Ok(true)
    }

    pub fn signed_out(&self, reason: Option<String>) {
        let keychain = self.keychain.lock().unwrap();
        if let Some(a) = self.account() {
            self.secrets.delete(&a);
        }
        *self.tokens.lock().unwrap() = Tokens::default();
        let user_id = self.user_id();
        let _ = self.save_settings(|s| s.user_id = None);
        drop(keychain);
        if let Some(uid) = user_id {
            self.forget_media_of(uid);
        }
        self.sso.cancel();
        *self.error.lock().unwrap() = reason;
        self.changed();
    }

    fn forget_media_of(&self, user_id: i64) {
        let root = self.data_dir.join("server-media");
        for (dir, _, _) in MEDIA_DIRS {
            let _ = std::fs::remove_dir_all(root.join(format!("{dir}-{user_id}")));
        }
    }

    pub fn set_backup(&self, on: bool) -> Result<(), String> {
        self.save_settings(|s| s.backup = on)?;
        self.changed();
        Ok(())
    }

    pub fn set_paused(&self, paused: bool) -> Result<(), String> {
        self.save_settings(|s| s.paused = paused)?;
        self.changed();
        Ok(())
    }

    pub(crate) fn allows(&self, url: &str) -> bool {
        let under = |base: &str| {
            url.strip_prefix(base)
                .is_some_and(|rest| rest.starts_with('/'))
        };
        let probe = |base: &str| url == format!("{base}{SSO_CONFIG_PATH}");
        let settings = self.settings();
        settings.url.as_deref().is_some_and(under)
            || self.probing.lock().unwrap().as_deref().is_some_and(probe)
            || self
                .signing_in
                .lock()
                .unwrap()
                .as_deref()
                .is_some_and(under)
    }

    pub async fn media(&self, src: &str) -> Result<(Vec<u8>, &'static str), (u16, String)> {
        self.media_through(src, |path| std::fs::read(path)).await
    }

    pub fn video_converting(&self, src: &str) -> bool {
        self.converting.lock().unwrap().contains(src)
    }

    async fn fresh_access(&self, base: &str, stale: Option<&str>) -> Option<String> {
        let mut last_failed = self.refreshing.lock().await;
        let refresh = {
            let s = self.settings.lock().unwrap();
            let t = self.tokens.lock().unwrap();
            if s.url.as_deref() != Some(base) {
                return None;
            }
            if t.access.as_deref() != stale {
                return t.access.clone();
            }
            t.refresh.clone()?
        };
        if last_failed
            .as_ref()
            .is_some_and(|(r, at)| *r == refresh && at.elapsed() < REFRESH_PAUSE)
        {
            return None;
        }
        *last_failed = Some((refresh.clone(), Instant::now()));
        let body = serde_json::to_vec(&serde_json::json!({ "refresh": refresh })).ok()?;
        let res = self
            .http
            .post(format!("{base}/api/auth/token/refresh/"))
            .header("Content-Type", "application/json")
            .body(body)
            .send()
            .await
            .ok()?;
        if !res.status().is_success() {
            return None;
        }
        let answer: serde_json::Value = serde_json::from_slice(&res.bytes().await.ok()?).ok()?;
        let access = answer.get("access")?.as_str()?.to_owned();
        *last_failed = None;
        let mut t = self.tokens.lock().unwrap();
        if t.refresh.as_deref() != Some(refresh.as_str()) {
            return None;
        }
        if t.access.as_deref() == stale {
            t.access = Some(access.clone());
        }
        Some(access)
    }

    async fn send_authed(
        &self,
        base: &str,
        access: Option<String>,
        ask: impl Fn(Option<&str>) -> reqwest::RequestBuilder,
    ) -> Result<reqwest::Response, (u16, String)> {
        let unreachable = |e: reqwest::Error| (502, format!("couldn't reach {base}: {e}"));
        let res = ask(access.as_deref()).send().await.map_err(unreachable)?;
        if res.status() != reqwest::StatusCode::UNAUTHORIZED {
            return Ok(res);
        }
        match self.fresh_access(base, access.as_deref()).await {
            Some(token) => ask(Some(&token)).send().await.map_err(unreachable),
            None => Ok(res),
        }
    }

    pub async fn original(
        &self,
        src: &str,
        range: Option<&str>,
    ) -> Result<Original, (u16, String)> {
        let MediaSession {
            url: base, access, ..
        } = self
            .media_session()
            .ok_or((503, "not connected".to_string()))?;
        let (_, video) =
            original_path(&base, src).ok_or((400, format!("not an original: {src}")))?;
        let turn = if video {
            0
        } else {
            self.original_turn.fetch_add(1, Ordering::SeqCst) + 1
        };
        let ranges = video.then(|| capped_range(range));
        let mut res = self
            .send_authed(&base, access, |token| {
                let mut req = self.http.get(src);
                if let Some(t) = token {
                    req = req.bearer_auth(t);
                }
                if let Some(r) = &ranges {
                    req = req.header("Range", r);
                }
                req
            })
            .await?;
        let status = res.status();
        if !status.is_success() {
            return Err((status.as_u16(), format!("server answered {status}")));
        }
        let header = |name: &str| {
            res.headers()
                .get(name)
                .and_then(|v| v.to_str().ok())
                .map(str::to_owned)
        };
        let content_range = header("content-range").filter(|_| status.as_u16() == 206);
        let mime = header("content-type");
        if video {
            match video_delivery(
                status.as_u16(),
                content_range.is_some(),
                res.content_length(),
            ) {
                Delivery::Converting => {
                    let _ = res.chunk().await;
                    self.converting.lock().unwrap().insert(src.to_owned());
                    return Err((503, "LibrePhotos is converting this video".to_string()));
                }
                Delivery::Unseekable => {
                    return Err((
                        415,
                        "the server sends this video without ranges".to_string(),
                    ));
                }
                Delivery::Ranged | Delivery::Whole => {
                    self.converting.lock().unwrap().remove(src);
                }
            }
        }
        let cap = if video { ORIGINAL_CHUNK } else { ORIGINAL_MAX };
        let mut bytes = Vec::new();
        while let Some(chunk) = res.chunk().await.map_err(|e| (502, e.to_string()))? {
            if !video && self.original_turn.load(Ordering::SeqCst) != turn {
                return Err((409, "a newer original was asked for".to_string()));
            }
            bytes.extend_from_slice(&chunk);
            if bytes.len() as u64 > cap {
                return Err((415, "the original is too big to show".to_string()));
            }
        }
        let mime = mime.unwrap_or_else(|| sniff_mime(&bytes).to_string());
        Ok(Original {
            status: status.as_u16(),
            bytes,
            mime,
            content_range,
            video,
        })
    }

    async fn media_through(
        &self,
        src: &str,
        read_cached: impl FnOnce(&Path) -> std::io::Result<Vec<u8>> + Send,
    ) -> Result<(Vec<u8>, &'static str), (u16, String)> {
        let MediaSession {
            url: base,
            user_id,
            access,
        } = self
            .media_session()
            .ok_or((503, "not connected".to_string()))?;
        let (dir, file) = media_path(&base, src).ok_or((400, format!("not a thumbnail: {src}")))?;
        let uid = user_id.map(|u| u.to_string()).unwrap_or_default();
        let path = self
            .data_dir
            .join("server-media")
            .join(format!("{dir}-{uid}"))
            .join(file);
        let cached = !UNCACHED_DIRS.contains(&dir);
        if cached && let Ok(b) = read_cached(&path) {
            let mime = sniff_mime(&b);
            return Ok((b, mime));
        }
        let res = self
            .send_authed(&base, access, |token| {
                let req = self.http.get(src);
                match token {
                    Some(t) => req.bearer_auth(t),
                    None => req,
                }
            })
            .await?;
        let status = res.status();
        if !status.is_success() {
            return Err((status.as_u16(), format!("server answered {status}")));
        }
        let bytes = res
            .bytes()
            .await
            .map_err(|e| (502, e.to_string()))?
            .to_vec();
        let still_signed_in = || self.connected() && self.user_id() == user_id;
        if cached
            && still_signed_in()
            && let Some(parent) = path.parent()
            && std::fs::create_dir_all(parent).is_ok()
        {
            let tmp = path.with_extension("tmp");
            if std::fs::write(&tmp, &bytes).is_ok() {
                let _ = std::fs::rename(&tmp, &path);
            }
        }
        let mime = sniff_mime(&bytes);
        Ok((bytes, mime))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server(dir: &Path, store: auth::MemoryStore) -> Arc<Server> {
        Server::new(dir.to_path_buf(), Box::new(store), Box::new(|| ()))
    }

    #[test]
    fn media_paths_follow_the_api_client() {
        let base = "http://h:8000";
        let hash = "5d41402abc4b2a76b9719d911017c5921";
        assert_eq!(
            media_path(base, &format!("{base}/media/square_thumbnails/{hash}")),
            Some(("square_thumbnails", hash))
        );
        assert_eq!(
            media_path(base, &format!("{base}/media/square_thumbnails/{hash}.webp")),
            Some(("square_thumbnails", &*format!("{hash}.webp")))
        );
        assert!(media_path(base, &format!("{base}/media/thumbnails_big/{hash}")).is_some());
        assert!(media_path(base, &format!("{base}/media/photos/{hash}")).is_none());
        assert!(media_path(base, &format!("http://evil/media/square_thumbnails/{hash}")).is_none());
        assert!(media_path(base, &format!("{base}/media/square_thumbnails/../x")).is_none());
        assert!(media_path(base, &format!("{base}/media/square_thumbnails/")).is_none());
        assert_eq!(
            media_path(base, &format!("{base}/media/faces/{hash}_12.jpg")),
            Some(("faces", &*format!("{hash}_12.jpg")))
        );
        assert!(media_path(base, &format!("{base}/media/square_thumbnails/{hash}_1")).is_none());
        assert!(media_path(base, &format!("{base}/media/faces/../{hash}.jpg")).is_none());
        assert!(media_path(base, &format!("{base}/media/faces/a b.jpg")).is_none());
        assert_eq!(
            web_page_url("http://h:8000/", "/album/user/3"),
            Some("http://h:8000/album/user/3".to_string())
        );
        assert_eq!(
            web_page_url(base, &format!("/photo/{hash}")),
            Some(format!("{base}/photo/{hash}"))
        );
        assert!(web_page_url(base, "album/user/3").is_none());
        assert!(web_page_url(base, "//evil.example/x").is_none());
        assert!(web_page_url(base, "/a/../admin").is_none());
        assert!(web_page_url(base, "/a b").is_none());
        assert!(web_page_url(base, "/a/%2e%2e/admin").is_none());
        assert!(web_page_url(base, "/a\"&calc").is_none());
        assert_eq!(
            original_path(base, &format!("{base}/media/photos/{hash}")),
            Some((hash, false))
        );
        assert_eq!(
            original_path(base, &format!("{base}/media/photos/{hash}.mp4")),
            Some((&*format!("{hash}.mp4"), true))
        );
        assert!(original_path(base, &format!("{base}/media/photos/../x")).is_none());
        assert!(original_path(base, &format!("{base}/media/photos/")).is_none());
        assert!(original_path(base, &format!("http://evil/media/photos/{hash}")).is_none());
        assert!(original_path(base, &format!("{base}/media/thumbnails_big/{hash}")).is_none());
        assert_eq!(sniff_mime(b"\xFF\xD8\xFF"), "image/jpeg");
        assert_eq!(sniff_mime(b"RIFF\0\0\0\0WEBPVP8 "), "image/webp");
    }

    #[test]
    fn a_video_range_is_cut_to_one_chunk() {
        let chunk = ORIGINAL_CHUNK;
        assert_eq!(capped_range(None), format!("bytes=0-{}", chunk - 1));
        assert_eq!(
            capped_range(Some("bytes=0-")),
            format!("bytes=0-{}", chunk - 1)
        );
        assert_eq!(capped_range(Some("bytes=100-199")), "bytes=100-199");
        assert_eq!(
            capped_range(Some("bytes=10-999999999")),
            format!("bytes=10-{}", 10 + chunk - 1)
        );
        assert_eq!(capped_range(Some("bytes=-500")), "bytes=-500");
        assert_eq!(
            capped_range(Some("bytes=-999999999")),
            format!("bytes=-{chunk}")
        );
        assert_eq!(
            capped_range(Some("bytes=9-3")),
            format!("bytes=9-{}", 9 + chunk - 1)
        );
        assert_eq!(
            capped_range(Some("items=1-2")),
            format!("bytes=0-{}", chunk - 1)
        );
    }

    #[test]
    fn sign_in_saves_settings_and_keeps_tokens_out_of_the_file() {
        let dir = std::env::temp_dir().join(format!("lpview-server-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let s = server(&dir, auth::MemoryStore::default());
        assert!(!s.connected());
        let sign_in = SignIn {
            url: "http://h".into(),
            username: "bob".into(),
            user_id: 3,
            refresh: "refresh-token".into(),
            access: "access-token".into(),
        };
        assert!(s.signed_in(sign_in.clone()).is_err());
        assert!(!s.allows("http://h/api/auth/token/obtain/"));
        assert_eq!(s.prepare_sign_in("h/api/").unwrap(), "https://h");
        let url = s.prepare_sign_in("http://h").unwrap();
        assert!(s.allows(&format!("{url}/api/auth/token/obtain/")));
        assert!(!s.allows("http://hx/api/"));
        assert_eq!(s.probe("other").unwrap(), "https://other");
        assert!(s.allows("https://other/api/auth/sso/config/"));
        assert!(!s.allows("https://other/api/auth/token/obtain/"));
        assert!(!s.allows("https://other/api/auth/sso/config/x"));
        assert!(s.sso_begin("https://other").is_err());
        s.signed_in(sign_in).unwrap();
        s.set_backup(true).unwrap();
        assert!(s.connected());
        let text = std::fs::read_to_string(dir.join("settings.json")).unwrap();
        assert!(!text.contains("refresh-token"));

        let store = auth::MemoryStore::default();
        store.set("http://h|bob", "refresh-token").unwrap();
        let again = server(&dir, store);
        assert!(again.connected());
        assert!(again.settings().backup);
        assert_eq!(again.session().refresh.as_deref(), Some("refresh-token"));
        assert_eq!(again.session().user_id, Some(3));
        assert!(again.allows("http://h/api/photos/"));
        again.signed_out(Some("Your sign-in expired. Sign in again.".into()));
        assert!(!again.connected());
        assert_eq!(again.session().refresh, None);
        assert_eq!(again.settings().username.as_deref(), Some("bob"));
        assert!(again.state().error.is_some());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_rotation_replaces_the_stored_sign_in_only_while_it_is_the_one_sent() {
        let dir = fresh_dir("rotation");
        let s = server(&dir, auth::MemoryStore::default());
        sign_in(&s, "http://localhost:1", "alice");
        let rotate = |sent: &str, to: &str| {
            s.rotated(Rotated {
                sent: sent.into(),
                refresh: to.into(),
                access: format!("access of {to}"),
            })
            .unwrap()
        };
        assert!(!rotate("refresh of someone", "r2"));
        assert_eq!(s.session().refresh.as_deref(), Some("refresh of alice"));
        assert!(rotate("refresh of alice", "r2"));
        assert_eq!(s.session().refresh.as_deref(), Some("r2"));
        assert_eq!(
            s.media_session().unwrap().access.as_deref(),
            Some("access of r2")
        );
        assert!(!rotate("refresh of alice", "r3"));
        let store = auth::MemoryStore::default();
        store.set("http://localhost:1|alice", "r2").unwrap();
        assert_eq!(server(&dir, store).session().refresh.as_deref(), Some("r2"));
        s.signed_out(None);
        assert!(!rotate("r2", "r4"));
        assert_eq!(s.session().refresh, None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    struct LockedKeychain {
        locked: Arc<std::sync::atomic::AtomicBool>,
        kept: auth::MemoryStore,
    }

    impl SecretStore for LockedKeychain {
        fn get(&self, account: &str) -> Option<String> {
            self.kept.get(account)
        }
        fn set(&self, account: &str, secret: &str) -> Result<(), String> {
            if self.locked.load(std::sync::atomic::Ordering::SeqCst) {
                return Err("the keychain is locked".into());
            }
            self.kept.set(account, secret)
        }
        fn delete(&self, account: &str) {
            self.kept.delete(account);
        }
    }

    #[test]
    fn a_rotation_the_keychain_refuses_is_kept_for_the_session() {
        let dir = fresh_dir("rotation-locked");
        let locked = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let store = LockedKeychain {
            locked: locked.clone(),
            kept: auth::MemoryStore::default(),
        };
        let s = Server::new(dir.clone(), Box::new(store), Box::new(|| ()));
        sign_in(&s, "http://localhost:1", "alice");
        locked.store(true, std::sync::atomic::Ordering::SeqCst);
        assert!(
            s.rotated(Rotated {
                sent: "refresh of alice".into(),
                refresh: "r2".into(),
                access: "a2".into(),
            })
            .unwrap()
        );
        assert_eq!(s.session().refresh.as_deref(), Some("r2"));
        assert_eq!(s.media_session().unwrap().access.as_deref(), Some("a2"));
        assert_eq!(
            s.secrets.get("http://localhost:1|alice").as_deref(),
            Some("refresh of alice")
        );
        assert_eq!(s.state().error.as_deref(), Some(UNSAVED_SIGN_IN));
        locked.store(false, std::sync::atomic::Ordering::SeqCst);
        assert!(
            s.rotated(Rotated {
                sent: "r2".into(),
                refresh: "r3".into(),
                access: "a3".into(),
            })
            .unwrap()
        );
        assert_eq!(s.state().error, None);
        assert_eq!(
            s.secrets.get("http://localhost:1|alice").as_deref(),
            Some("r3")
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_sign_in_the_keychain_refuses_is_kept_for_the_session() {
        let dir = fresh_dir("sign-in-locked");
        let locked = Arc::new(std::sync::atomic::AtomicBool::new(true));
        let store = LockedKeychain {
            locked: locked.clone(),
            kept: auth::MemoryStore::default(),
        };
        let s = Server::new(dir.clone(), Box::new(store), Box::new(|| ()));
        sign_in(&s, "http://localhost:1", "alice");
        assert!(s.state().connected);
        assert_eq!(s.session().refresh.as_deref(), Some("refresh of alice"));
        assert_eq!(s.state().error.as_deref(), Some(UNSAVED_SIGN_IN));
        assert_eq!(s.secrets.get("http://localhost:1|alice"), None);
        locked.store(false, std::sync::atomic::Ordering::SeqCst);
        sign_in(&s, "http://localhost:1", "alice");
        assert_eq!(s.state().error, None);
        assert_eq!(
            s.secrets.get("http://localhost:1|alice").as_deref(),
            Some("refresh of alice")
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_rotation_after_the_keychain_was_cleared_for_a_sign_out_is_dropped() {
        let dir = fresh_dir("rotation-sign-out");
        let s = server(&dir, auth::MemoryStore::default());
        sign_in(&s, "http://localhost:1", "alice");
        std::thread::scope(|scope| {
            let out = s.keychain.lock().unwrap();
            let rotating = scope.spawn(|| {
                s.rotated(Rotated {
                    sent: "refresh of alice".into(),
                    refresh: "r2".into(),
                    access: "a2".into(),
                })
            });
            std::thread::sleep(Duration::from_millis(50));
            *s.tokens.lock().unwrap() = Tokens::default();
            drop(out);
            assert!(!rotating.join().unwrap().unwrap());
        });
        assert_eq!(
            s.secrets.get("http://localhost:1|alice").as_deref(),
            Some("refresh of alice")
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn sign_out_forgets_the_server_media_of_the_account() {
        let dir = fresh_dir("forget-media");
        let s = server(&dir, auth::MemoryStore::default());
        sign_in(&s, "http://localhost:1", "alice");
        let kept = dir.join("server-media").join("faces-4");
        for d in [
            dir.join("server-media").join("square_thumbnails-3"),
            kept.clone(),
        ] {
            std::fs::create_dir_all(&d).unwrap();
            std::fs::write(d.join("x"), b"x").unwrap();
        }
        s.signed_out(None);
        assert!(
            !dir.join("server-media")
                .join("square_thumbnails-3")
                .exists()
        );
        assert!(kept.join("x").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn an_avatar_is_a_server_media_path_without_traversal() {
        let base = "http://h:8000";
        assert_eq!(
            media_path(base, "http://h:8000/media/avatars/me_x1.jpg"),
            Some(("avatars", "me_x1.jpg"))
        );
        assert_eq!(
            media_path(base, "http://h:8000/media/avatars/../secret"),
            None
        );
        assert_eq!(
            media_path(base, "http://h:8000/media/avatars/.hidden"),
            None
        );
        assert_eq!(
            media_path(base, "http://h:8000/media/avatars/a/b.jpg"),
            None
        );
        assert_eq!(media_path(base, "http://h:8000/media/faces/a.b.jpg"), None);
    }

    const THUMBNAIL: &str = "/media/square_thumbnails/5d41402abc4b2a76b9719d911017c592";

    fn fresh_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lpview-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn sign_in(s: &Server, url: &str, username: &str) {
        let url = s.prepare_sign_in(url).unwrap();
        s.signed_in(SignIn {
            url,
            username: username.into(),
            user_id: 3,
            refresh: format!("refresh of {username}"),
            access: format!("access-of-{username}"),
        })
        .unwrap();
    }

    fn photo_server() -> (String, std::thread::JoinHandle<Option<String>>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let authorization = std::thread::spawn(move || {
            use std::io::{BufRead, BufReader, Write};
            let (mut stream, _) = listener.accept().unwrap();
            let sent = BufReader::new(stream.try_clone().unwrap())
                .lines()
                .map(|line| line.unwrap())
                .take_while(|line| !line.is_empty())
                .find_map(|line| {
                    line.to_ascii_lowercase()
                        .strip_prefix("authorization: ")
                        .map(str::to_string)
                });
            stream
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\n\xFF\xD8\xFF")
                .unwrap();
            sent
        });
        (url, authorization)
    }

    fn answering_server(answer: &'static [u8]) -> (String, std::thread::JoinHandle<Vec<String>>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let headers = std::thread::spawn(move || {
            use std::io::{BufRead, BufReader, Write};
            let (mut stream, _) = listener.accept().unwrap();
            let sent: Vec<String> = BufReader::new(stream.try_clone().unwrap())
                .lines()
                .map(|line| line.unwrap().to_ascii_lowercase())
                .take_while(|line| !line.is_empty())
                .collect();
            stream.write_all(answer).unwrap();
            sent
        });
        (url, headers)
    }

    #[test]
    fn a_video_without_length_or_ranges_is_being_converted() {
        assert_eq!(video_delivery(206, true, Some(4)), Delivery::Ranged);
        assert_eq!(video_delivery(200, false, None), Delivery::Converting);
        assert_eq!(video_delivery(200, false, Some(10)), Delivery::Whole);
        assert_eq!(
            video_delivery(200, false, Some(ORIGINAL_CHUNK + 1)),
            Delivery::Unseekable
        );
    }

    fn answering_in_turn(
        answers: Vec<&'static [u8]>,
    ) -> (String, std::thread::JoinHandle<Vec<Vec<String>>>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let seen = std::thread::spawn(move || {
            use std::io::{BufRead, BufReader, Read, Write};
            let mut seen = Vec::new();
            for answer in answers {
                let (mut stream, _) = listener.accept().unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut sent = Vec::new();
                loop {
                    let mut line = String::new();
                    reader.read_line(&mut line).unwrap();
                    let line = line.trim_end().to_ascii_lowercase();
                    if line.is_empty() {
                        break;
                    }
                    sent.push(line);
                }
                let length = sent
                    .iter()
                    .find_map(|l| l.strip_prefix("content-length: "))
                    .and_then(|n| n.parse::<usize>().ok())
                    .unwrap_or(0);
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                sent.push(String::from_utf8_lossy(&body).into_owned());
                stream.write_all(answer).unwrap();
                seen.push(sent);
            }
            seen
        });
        (url, seen)
    }

    #[tokio::test]
    async fn a_refused_original_is_asked_again_with_a_fresh_token() {
        let dir = fresh_dir("original-refresh");
        let s = server(&dir, auth::MemoryStore::default());
        let (url, seen) = answering_in_turn(vec![
            b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 27\r\nConnection: close\r\n\r\n{\"access\":\"access-renewed\"}",
            b"HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc",
        ]);
        sign_in(&s, &url, "alice");
        let hash = "5d41402abc4b2a76b9719d911017c5924";
        let o = s
            .original(&format!("{url}/media/photos/{hash}"), None)
            .await
            .unwrap();
        assert_eq!(o.bytes, b"abc");
        let seen = seen.join().unwrap();
        assert!(seen[0].contains(&"authorization: bearer access-of-alice".to_string()));
        assert!(seen[1][0].starts_with("post /api/auth/token/refresh/"));
        assert!(seen[1].contains(&"{\"refresh\":\"refresh of alice\"}".to_string()));
        assert!(seen[2].contains(&"authorization: bearer access-renewed".to_string()));
        assert_eq!(
            s.media_session().and_then(|m| m.access).as_deref(),
            Some("access-renewed")
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn routing_server(connections: usize) -> (String, std::thread::JoinHandle<Vec<Vec<String>>>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let seen = std::thread::spawn(move || {
            use std::io::{BufRead, BufReader, Read, Write};
            let mut seen = Vec::new();
            for _ in 0..connections {
                let (mut stream, _) = listener.accept().unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut sent = Vec::new();
                loop {
                    let mut line = String::new();
                    reader.read_line(&mut line).unwrap();
                    let line = line.trim_end().to_ascii_lowercase();
                    if line.is_empty() {
                        break;
                    }
                    sent.push(line);
                }
                let length = sent
                    .iter()
                    .find_map(|l| l.strip_prefix("content-length: "))
                    .and_then(|n| n.parse::<usize>().ok())
                    .unwrap_or(0);
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                let answer: &[u8] = if sent[0].starts_with("post /api/auth/token/refresh/") {
                    b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 27\r\nConnection: close\r\n\r\n{\"access\":\"access-renewed\"}"
                } else if sent.contains(&"authorization: bearer access-renewed".to_string()) {
                    b"HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc"
                } else {
                    b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                };
                stream.write_all(answer).unwrap();
                seen.push(sent);
            }
            seen
        });
        (url, seen)
    }

    #[tokio::test]
    async fn refused_thumbnails_share_one_refresh() {
        let dir = fresh_dir("original-one-refresh");
        let s = server(&dir, auth::MemoryStore::default());
        let (url, seen) = routing_server(5);
        sign_in(&s, &url, "alice");
        let a = format!("{url}/media/square_thumbnails/5d41402abc4b2a76b9719d911017c5926");
        let b = format!("{url}/media/thumbnails_big/5d41402abc4b2a76b9719d911017c5927");
        let (first, second) = tokio::join!(s.media(&a), s.media(&b));
        assert_eq!(first.unwrap().0, b"abc");
        assert_eq!(second.unwrap().0, b"abc");
        let refreshes = seen
            .join()
            .unwrap()
            .iter()
            .filter(|sent| sent[0].starts_with("post "))
            .count();
        assert_eq!(refreshes, 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn a_request_without_an_access_token_refreshes_too() {
        let dir = fresh_dir("original-no-access");
        let s = server(&dir, auth::MemoryStore::default());
        let (url, seen) = routing_server(3);
        sign_in(&s, &url, "alice");
        s.set_access(None);
        let o = s
            .original(
                &format!("{url}/media/photos/5d41402abc4b2a76b9719d911017c5928"),
                None,
            )
            .await
            .unwrap();
        assert_eq!(o.bytes, b"abc");
        let seen = seen.join().unwrap();
        assert!(!seen[0].iter().any(|l| l.starts_with("authorization:")));
        assert!(seen[1][0].starts_with("post /api/auth/token/refresh/"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn a_video_being_converted_is_left_to_the_server() {
        let dir = fresh_dir("original-converting");
        let s = server(&dir, auth::MemoryStore::default());
        let (url, seen) = answering_in_turn(vec![
            b"HTTP/1.1 200 OK\r\nContent-Type: video/mp4\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n4\r\nabcd\r\n0\r\n\r\n",
        ]);
        sign_in(&s, &url, "alice");
        let src = format!("{url}/media/photos/5d41402abc4b2a76b9719d911017c5925.mp4");
        assert!(!s.video_converting(&src));
        assert!(
            s.original(&src, None)
                .await
                .is_err_and(|(status, _)| status == 503)
        );
        assert!(s.video_converting(&src));
        seen.join().unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn a_server_video_is_asked_for_one_chunk_and_answered_as_the_server_did() {
        let dir = fresh_dir("original-video");
        let s = server(&dir, auth::MemoryStore::default());
        let (url, headers) = answering_server(
            b"HTTP/1.1 206 Partial Content\r\nContent-Type: video/mp4\r\nContent-Range: bytes 0-3/100\r\nContent-Length: 4\r\nConnection: close\r\n\r\nabcd",
        );
        sign_in(&s, &url, "alice");
        let hash = "5d41402abc4b2a76b9719d911017c5923";
        let o = s
            .original(&format!("{url}/media/photos/{hash}.mp4"), Some("bytes=0-"))
            .await
            .unwrap();
        assert_eq!((o.status, o.video), (206, true));
        assert_eq!(o.bytes, b"abcd");
        assert_eq!(o.mime, "video/mp4");
        assert_eq!(o.content_range.as_deref(), Some("bytes 0-3/100"));
        let sent = headers.join().unwrap();
        assert!(sent.contains(&format!("range: bytes=0-{}", ORIGINAL_CHUNK - 1)));
        assert!(sent.contains(&"authorization: bearer access-of-alice".to_string()));
        assert!(
            s.original(&format!("{url}/media/thumbnails_big/{hash}"), None)
                .await
                .is_err_and(|(status, _)| status == 400)
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn a_thumbnail_request_keeps_the_sign_in_it_started_with() {
        let dir = fresh_dir("media-sign-in");
        let s = server(&dir, auth::MemoryStore::default());
        let (former, authorization) = photo_server();
        sign_in(&s, &former, "alice");
        s.signed_out(None);
        s.media_through(&format!("{former}{THUMBNAIL}"), |_| {
            sign_in(&s, "http://localhost:1", "bob");
            Err(std::io::ErrorKind::NotFound.into())
        })
        .await
        .unwrap();
        assert_eq!(authorization.join().unwrap(), None);

        let (current, authorization) = photo_server();
        sign_in(&s, &current, "bob");
        s.media(&format!("{current}{THUMBNAIL}2")).await.unwrap();
        assert_eq!(
            authorization.join().unwrap().as_deref(),
            Some("bearer access-of-bob")
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    struct SlowStore {
        saving: std::sync::mpsc::Sender<()>,
        saved: Mutex<std::sync::mpsc::Receiver<()>>,
    }

    impl SecretStore for SlowStore {
        fn get(&self, _: &str) -> Option<String> {
            None
        }
        fn set(&self, _: &str, _: &str) -> Result<(), String> {
            self.saving.send(()).unwrap();
            self.saved.lock().unwrap().recv().unwrap();
            Ok(())
        }
        fn delete(&self, _: &str) {}
    }

    #[test]
    fn a_new_address_is_never_seen_with_the_former_tokens() {
        let dir = fresh_dir("sign-in-steps");
        let (saving, is_saving) = std::sync::mpsc::channel();
        let (save, saved) = std::sync::mpsc::channel();
        let store = SlowStore {
            saving,
            saved: Mutex::new(saved),
        };
        let s = Server::new(dir.clone(), Box::new(store), Box::new(|| ()));
        save.send(()).unwrap();
        sign_in(&s, "http://localhost:1", "alice");
        is_saving.recv().unwrap();
        std::thread::scope(|scope| {
            let signing_in = scope.spawn(|| sign_in(&s, "http://localhost:2", "bob"));
            is_saving.recv().unwrap();
            let media = s.media_session().unwrap();
            let session = s.session();
            save.send(()).unwrap();
            signing_in.join().unwrap();
            assert_eq!(media.url, "http://localhost:2");
            assert_eq!(media.access, None);
            assert_eq!((session.user_id, session.refresh), (None, None));
        });
        let media = s.media_session().unwrap();
        assert_eq!(media.access.as_deref(), Some("access-of-bob"));
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
