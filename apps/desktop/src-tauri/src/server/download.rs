use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Deserialize;

use super::Server;
use crate::{blocking, filelock};

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DownloadOriginal {
    pub server: String,
    pub user_id: i64,
    pub image_hash: String,
    pub name: String,
}

#[derive(Debug, Clone)]
pub struct SaveOriginal {
    pub server: String,
    pub user_id: i64,
    pub image_hash: String,
    pub path: PathBuf,
}

pub const ACCOUNT_CHANGED: &str = "signed in to another account, so the photo was not saved";

const PART_EXT: &str = "lpview-part";
const STALE_PART_AGE: Duration = Duration::from_secs(600);
const READ_TIMEOUT: Duration = if cfg!(test) {
    Duration::from_secs(2)
} else {
    Duration::from_secs(60)
};

static PART: AtomicU64 = AtomicU64::new(0);

pub fn valid_hash(hash: &str) -> bool {
    !hash.is_empty() && hash.len() <= 80 && hash.bytes().all(|c| c.is_ascii_alphanumeric())
}

pub fn suggested_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or_default().trim();
    let clean: String = base
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let clean = clean.trim_start_matches('.').to_string();
    if clean.is_empty() {
        "photo".into()
    } else {
        clean
    }
}

const PART_STEM_MAX: usize = 200;

fn part_stem(name: &str) -> &str {
    if name.len() <= PART_STEM_MAX {
        return name;
    }
    let end = (0..=PART_STEM_MAX)
        .rev()
        .find(|&i| name.is_char_boundary(i))
        .unwrap_or(0);
    &name[..end]
}

pub fn part_path(target: &Path) -> Option<PathBuf> {
    let name = part_stem(target.file_name()?.to_str()?);
    let n = PART.fetch_add(1, Ordering::Relaxed);
    Some(target.with_file_name(format!(".{name}.{}-{n}.{PART_EXT}", std::process::id())))
}

fn part_owner(file_name: &str, of: &str) -> Option<u32> {
    let rest = file_name
        .strip_prefix('.')?
        .strip_prefix(part_stem(of))?
        .strip_prefix('.')?
        .strip_suffix(PART_EXT)?
        .strip_suffix('.')?;
    let (pid, n) = rest.split_once('-')?;
    n.parse::<u64>().ok()?;
    pid.parse().ok()
}

pub fn sweep_stale_parts(target: &Path) {
    let (Some(dir), Some(of)) = (target.parent(), target.file_name().and_then(|n| n.to_str()))
    else {
        return;
    };
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(pid) = name.to_str().and_then(|n| part_owner(n, of)) else {
            continue;
        };
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.elapsed().ok())
            .is_some_and(|age| age >= STALE_PART_AGE);
        if pid != std::process::id() && old {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

pub fn original_url(server: &str, image_hash: &str) -> String {
    format!("{server}/media/photos/{image_hash}?original=1")
}

fn download_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .read_timeout(READ_TIMEOUT)
            .user_agent(concat!("LibrePhotos-Viewer/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("HTTP client")
    })
}

async fn write_chunk<B: AsRef<[u8]> + Send + 'static>(
    file: std::fs::File,
    chunk: B,
) -> Result<std::fs::File, String> {
    blocking(move || {
        let mut file = file;
        file.write_all(chunk.as_ref()).map_err(|e| e.to_string())?;
        Ok(file)
    })
    .await
}

impl Server {
    fn is_account(&self, server: &str, user_id: i64) -> bool {
        let s = self.settings.lock().unwrap();
        s.url.as_deref() == Some(server)
            && s.user_id == Some(user_id)
            && self.tokens.lock().unwrap().refresh.is_some()
    }

    pub async fn save_original(&self, request: SaveOriginal) -> Result<u64, String> {
        if !valid_hash(&request.image_hash) {
            return Err("not a photo of the server".into());
        }
        if !self.is_account(&request.server, request.user_id) {
            return Err(ACCOUNT_CHANGED.into());
        }
        let target = request.path.clone();
        let part = part_path(&target).ok_or("not a file name")?;
        let access = self.tokens.lock().unwrap().access.clone();
        let url = original_url(&request.server, &request.image_hash);
        let res = self
            .send_authed(&request.server, access, |token| {
                let req = download_client().get(&url);
                match token {
                    Some(t) => req.bearer_auth(t),
                    None => req,
                }
            })
            .await
            .map_err(|(_, e)| e)?;
        let status = res.status();
        if !status.is_success() {
            return Err(format!("the server answered {status}"));
        }
        let committed = self.write_original(&request, res, &part, &target).await;
        if committed.is_err() {
            let leftover = part.clone();
            let _ = blocking(move || {
                let _ = std::fs::remove_file(&leftover);
                Ok(())
            })
            .await;
        }
        committed
    }

    async fn write_original(
        &self,
        request: &SaveOriginal,
        mut res: reqwest::Response,
        part: &Path,
        target: &Path,
    ) -> Result<u64, String> {
        let (swept, created) = (target.to_path_buf(), part.to_path_buf());
        let mut file = blocking(move || {
            sweep_stale_parts(&swept);
            std::fs::File::create(&created).map_err(|e| e.to_string())
        })
        .await?;
        let mut total = 0u64;
        while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
            if !self.is_account(&request.server, request.user_id) {
                return Err(ACCOUNT_CHANGED.to_string());
            }
            total += chunk.len() as u64;
            file = write_chunk(file, chunk).await?;
        }
        blocking(move || file.sync_all().map_err(|e| e.to_string())).await?;
        if !self.is_account(&request.server, request.user_id) {
            return Err(ACCOUNT_CHANGED.to_string());
        }
        let (from, to) = (part.to_path_buf(), target.to_path_buf());
        blocking(move || {
            let _lock = filelock::lock_for_write(&to)?;
            filelock::rename_retrying(&from, &to).map_err(|e| e.to_string())
        })
        .await?;
        Ok(total)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::{SignIn, auth};
    use std::sync::Arc;

    fn fresh_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lpview-dl-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn signed_in(dir: &Path, url: &str) -> Arc<Server> {
        let s = Server::new(
            dir.join("data"),
            Box::new(auth::MemoryStore::default()),
            Box::new(|| ()),
        );
        let url = s.prepare_sign_in(url).unwrap();
        s.signed_in(SignIn {
            url,
            username: "alice".into(),
            user_id: 3,
            refresh: "refresh of alice".into(),
            access: "access-of-alice".into(),
        })
        .unwrap();
        s
    }

    fn photo_server(answer: &'static [u8]) -> (String, std::thread::JoinHandle<String>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let first = std::thread::spawn(move || {
            use std::io::{BufRead, BufReader};
            let (mut stream, _) = listener.accept().unwrap();
            let lines: Vec<String> = BufReader::new(stream.try_clone().unwrap())
                .lines()
                .map(|line| line.unwrap())
                .take_while(|line| !line.is_empty())
                .collect();
            stream.write_all(answer).unwrap();
            lines.join("\n").to_ascii_lowercase()
        });
        (url, first)
    }

    const HASH: &str = "5d41402abc4b2a76b9719d911017c5923";

    #[test]
    fn only_a_plain_hash_is_asked_for() {
        assert!(valid_hash(HASH));
        assert!(!valid_hash(""));
        assert!(!valid_hash("../etc/passwd"));
        assert!(!valid_hash("abc?original=0"));
        assert_eq!(
            original_url("http://h:8000", HASH),
            format!("http://h:8000/media/photos/{HASH}?original=1")
        );
    }

    #[test]
    fn the_part_file_sits_next_to_the_target_and_is_hidden() {
        let part = part_path(Path::new("/tmp/x/IMG_1.CR3")).unwrap();
        assert_eq!(part.parent(), Some(Path::new("/tmp/x")));
        let name = part.file_name().unwrap().to_str().unwrap();
        assert!(name.starts_with(".IMG_1.CR3."));
        assert!(name.ends_with(".lpview-part"));
        assert_ne!(part_path(Path::new("/tmp/x/IMG_1.CR3")), Some(part));
    }

    #[test]
    fn a_long_name_still_gives_a_part_file_name_the_disk_takes() {
        let dir = fresh_dir("long");
        let long = format!("{}.jpg", "é".repeat(120));
        let target = dir.join(&long);
        let part = part_path(&target).unwrap();
        let name = part.file_name().unwrap().to_str().unwrap();
        assert!(name.len() <= 255, "{} bytes", name.len());
        assert!(name.ends_with(".lpview-part"));
        std::fs::write(&part, b"x").unwrap();
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3600);
        let stale = dir.join(format!(".{}.1-0.lpview-part", part_stem(&long)));
        std::fs::write(&stale, b"x").unwrap();
        std::fs::File::options()
            .write(true)
            .open(&stale)
            .unwrap()
            .set_modified(old)
            .unwrap();
        sweep_stale_parts(&target);
        assert!(!stale.exists());
        assert!(part.exists());
    }

    fn streaming_server(parts: Vec<(&'static [u8], u64)>, length: usize) -> String {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            use std::io::{BufRead, BufReader};
            let (mut stream, _) = listener.accept().unwrap();
            let _: Vec<String> = BufReader::new(stream.try_clone().unwrap())
                .lines()
                .map(|line| line.unwrap())
                .take_while(|line| !line.is_empty())
                .collect();
            let head = format!(
                "HTTP/1.1 200 OK
Content-Type: image/jpeg
Content-Length: {length}
Connection: close

"
            );
            let _ = stream.write_all(head.as_bytes());
            for (bytes, wait_ms) in parts {
                std::thread::sleep(std::time::Duration::from_millis(wait_ms));
                let _ = stream.write_all(bytes);
                let _ = stream.flush();
            }
            std::thread::sleep(std::time::Duration::from_secs(6));
        });
        url
    }

    #[test]
    fn the_suggested_name_is_only_a_file_name() {
        assert_eq!(suggested_name("IMG_1.CR3"), "IMG_1.CR3");
        assert_eq!(suggested_name("../../evil/IMG_1.jpg"), "IMG_1.jpg");
        assert_eq!(suggested_name("C:\\Users\\x\\a:b?.jpg"), "ab.jpg");
        assert_eq!(suggested_name(".."), "photo");
        assert_eq!(suggested_name(""), "photo");
    }

    #[test]
    fn only_old_parts_of_other_runs_are_swept() {
        let dir = fresh_dir("sweep");
        let target = dir.join("photo.jpg");
        let other = dir.join(".photo.jpg.1-0.lpview-part");
        let ours = part_path(&target).unwrap();
        let unrelated = dir.join(".other.jpg.1-0.lpview-part");
        for f in [&other, &ours, &unrelated] {
            std::fs::write(f, b"x").unwrap();
        }
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3600);
        for f in [&other, &ours, &unrelated] {
            std::fs::File::options()
                .write(true)
                .open(f)
                .unwrap()
                .set_modified(old)
                .unwrap();
        }
        sweep_stale_parts(&target);
        assert!(!other.exists());
        assert!(ours.exists());
        assert!(unrelated.exists());
        assert_eq!(
            part_owner(".photo.jpg.12-3.lpview-part", "photo.jpg"),
            Some(12)
        );
        assert_eq!(part_owner(".photo.jpg.x-3.lpview-part", "photo.jpg"), None);
    }

    #[tokio::test]
    async fn a_slow_original_is_saved_while_bytes_keep_coming() {
        let dir = fresh_dir("slow");
        let url = streaming_server(
            vec![(b"ab", 0), (b"cd", 1200), (b"ef", 1200), (b"gh", 1200)],
            8,
        );
        let s = signed_in(&dir, &url);
        let target = dir.join("photo.jpg");
        let n = s
            .save_original(SaveOriginal {
                server: s.settings().url.unwrap(),
                user_id: 3,
                image_hash: HASH.into(),
                path: target.clone(),
            })
            .await
            .unwrap();
        assert_eq!(n, 8);
        assert_eq!(std::fs::read(&target).unwrap(), b"abcdefgh");
    }

    #[tokio::test]
    async fn a_stalled_original_gives_up_and_keeps_the_target() {
        let dir = fresh_dir("stalled");
        let url = streaming_server(vec![(b"ab", 0)], 8);
        let s = signed_in(&dir, &url);
        let target = dir.join("photo.jpg");
        std::fs::write(&target, b"old").unwrap();
        let err = s
            .save_original(SaveOriginal {
                server: s.settings().url.unwrap(),
                user_id: 3,
                image_hash: HASH.into(),
                path: target.clone(),
            })
            .await
            .unwrap_err();
        assert!(!err.is_empty());
        assert_eq!(std::fs::read(&target).unwrap(), b"old");
        let left = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().ends_with(".lpview-part"))
            .count();
        assert_eq!(left, 0);
    }

    #[tokio::test]
    async fn the_original_replaces_the_target_whole() {
        let dir = fresh_dir("whole");
        let (url, first) = photo_server(
            b"HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: 5\r\nConnection: close\r\n\r\nabcde",
        );
        let s = signed_in(&dir, &url);
        let target = dir.join("photo.jpg");
        std::fs::write(&target, b"old").unwrap();
        let n = s
            .save_original(SaveOriginal {
                server: s.settings().url.unwrap(),
                user_id: 3,
                image_hash: HASH.into(),
                path: target.clone(),
            })
            .await
            .unwrap();
        assert_eq!(n, 5);
        assert_eq!(std::fs::read(&target).unwrap(), b"abcde");
        let asked = first.join().unwrap();
        assert!(asked.starts_with(&format!("get /media/photos/{HASH}?original=1 ")));
        assert!(asked.contains("authorization: bearer access-of-alice"));
        let left: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".lpview-part"))
            .collect();
        assert!(left.is_empty());
    }

    #[tokio::test]
    async fn a_refused_original_leaves_the_target_as_it_was() {
        let dir = fresh_dir("refused");
        let (url, _first) = photo_server(
            b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        );
        let s = signed_in(&dir, &url);
        let target = dir.join("photo.jpg");
        std::fs::write(&target, b"old").unwrap();
        let err = s
            .save_original(SaveOriginal {
                server: s.settings().url.unwrap(),
                user_id: 3,
                image_hash: HASH.into(),
                path: target.clone(),
            })
            .await
            .unwrap_err();
        assert!(err.contains("404"));
        assert_eq!(std::fs::read(&target).unwrap(), b"old");
    }

    #[tokio::test]
    async fn another_account_saves_nothing() {
        let dir = fresh_dir("account");
        let s = signed_in(&dir, "http://127.0.0.1:9");
        let target = dir.join("photo.jpg");
        let err = s
            .save_original(SaveOriginal {
                server: s.settings().url.unwrap(),
                user_id: 4,
                image_hash: HASH.into(),
                path: target.clone(),
            })
            .await
            .unwrap_err();
        assert_eq!(err, ACCOUNT_CHANGED);
        assert!(!target.exists());
        s.signed_out(None);
        let err = s
            .save_original(SaveOriginal {
                server: s.settings().url.unwrap(),
                user_id: 3,
                image_hash: HASH.into(),
                path: target.clone(),
            })
            .await
            .unwrap_err();
        assert_eq!(err, ACCOUNT_CHANGED);
        assert!(!target.exists());
    }
}
