use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use serde::Deserialize;

use super::Server;

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SaveOriginal {
    pub server: String,
    pub user_id: i64,
    pub image_hash: String,
    pub path: String,
}

pub const ACCOUNT_CHANGED: &str = "signed in to another account, so the photo was not saved";

static PART: AtomicU64 = AtomicU64::new(0);

pub fn valid_hash(hash: &str) -> bool {
    !hash.is_empty() && hash.len() <= 80 && hash.bytes().all(|c| c.is_ascii_alphanumeric())
}

pub fn part_path(target: &Path) -> Option<PathBuf> {
    let name = target.file_name()?.to_str()?;
    let n = PART.fetch_add(1, Ordering::Relaxed);
    Some(target.with_file_name(format!(".{name}.{}-{n}.lpview-part", std::process::id())))
}

pub fn original_url(server: &str, image_hash: &str) -> String {
    format!("{server}/media/photos/{image_hash}?original=1")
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
        let target = PathBuf::from(&request.path);
        let part = part_path(&target).ok_or("not a file name")?;
        let access = self.tokens.lock().unwrap().access.clone();
        let url = original_url(&request.server, &request.image_hash);
        let mut res = self
            .send_authed(&request.server, access, |token| {
                let req = self.http.get(&url);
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
        let written = async {
            let mut file = std::fs::File::create(&part).map_err(|e| e.to_string())?;
            let mut total = 0u64;
            while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
                if !self.is_account(&request.server, request.user_id) {
                    return Err(ACCOUNT_CHANGED.to_string());
                }
                file.write_all(&chunk).map_err(|e| e.to_string())?;
                total += chunk.len() as u64;
            }
            file.sync_all().map_err(|e| e.to_string())?;
            Ok(total)
        }
        .await;
        let committed = written.and_then(|total| {
            if !self.is_account(&request.server, request.user_id) {
                return Err(ACCOUNT_CHANGED.to_string());
            }
            std::fs::rename(&part, &target).map_err(|e| e.to_string())?;
            Ok(total)
        });
        if committed.is_err() {
            let _ = std::fs::remove_file(&part);
        }
        committed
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
                path: target.to_string_lossy().into_owned(),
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
                path: target.to_string_lossy().into_owned(),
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
                path: target.to_string_lossy().into_owned(),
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
                path: target.to_string_lossy().into_owned(),
            })
            .await
            .unwrap_err();
        assert_eq!(err, ACCOUNT_CHANGED);
        assert!(!target.exists());
    }
}
