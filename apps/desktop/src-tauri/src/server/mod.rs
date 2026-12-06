pub mod auth;
pub mod backup;
pub mod http;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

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
    signing_in: Mutex<Option<String>>,
    error: Mutex<Option<String>>,
    pub(crate) requests: http::InFlight,
    emit: Emit,
}

const MEDIA_DIRS: [&str; 2] = ["square_thumbnails", "thumbnails_big"];

pub fn media_path<'a>(base: &str, src: &'a str) -> Option<(&'a str, &'a str)> {
    let rest = src.strip_prefix(base)?.strip_prefix("/media/")?;
    let (dir, file) = rest.split_once('/')?;
    let dir = MEDIA_DIRS.iter().find(|d| **d == dir)?;
    let stem = file.strip_suffix(".webp").unwrap_or(file);
    let ok =
        !stem.is_empty() && stem.len() <= 80 && stem.bytes().all(|c| c.is_ascii_alphanumeric());
    ok.then_some((dir, file))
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
            signing_in: Mutex::new(None),
            error: Mutex::new(None),
            requests: http::InFlight::default(),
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

    fn media_session(&self) -> Option<MediaSession> {
        let s = self.settings.lock().unwrap();
        let access = self.tokens.lock().unwrap().access.clone();
        Some(MediaSession {
            url: s.url.clone()?,
            user_id: s.user_id,
            access,
        })
    }

    pub fn prepare_sign_in(&self, url: &str) -> Result<String, String> {
        let url = auth::normalize_url(url)?;
        *self.signing_in.lock().unwrap() = Some(url.clone());
        Ok(url)
    }

    pub fn signed_in(&self, s: SignIn) -> Result<ServerState, String> {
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
        self.secrets
            .set(&format!("{}|{}", s.url, s.username), &s.refresh)?;
        *self.tokens.lock().unwrap() = Tokens {
            access: Some(s.access),
            refresh: Some(s.refresh),
        };
        *self.signing_in.lock().unwrap() = None;
        *self.error.lock().unwrap() = None;
        self.changed();
        Ok(self.state())
    }

    pub fn set_access(&self, token: Option<String>) {
        self.tokens.lock().unwrap().access = token;
    }

    pub fn signed_out(&self, reason: Option<String>) {
        if let Some(a) = self.account() {
            self.secrets.delete(&a);
        }
        *self.tokens.lock().unwrap() = Tokens::default();
        let _ = self.save_settings(|s| s.user_id = None);
        *self.error.lock().unwrap() = reason;
        self.changed();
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
        let settings = self.settings();
        settings.url.as_deref().is_some_and(under)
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
        if let Ok(b) = read_cached(&path) {
            let mime = sniff_mime(&b);
            return Ok((b, mime));
        }
        let mut req = self.http.get(src);
        if let Some(t) = access {
            req = req.bearer_auth(t);
        }
        let res = req
            .send()
            .await
            .map_err(|e| (502, format!("couldn't reach {base}: {e}")))?;
        let status = res.status();
        if !status.is_success() {
            return Err((status.as_u16(), format!("server answered {status}")));
        }
        let bytes = res
            .bytes()
            .await
            .map_err(|e| (502, e.to_string()))?
            .to_vec();
        if let Some(parent) = path.parent()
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
        assert_eq!(sniff_mime(b"\xFF\xD8\xFF"), "image/jpeg");
        assert_eq!(sniff_mime(b"RIFF\0\0\0\0WEBPVP8 "), "image/webp");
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
