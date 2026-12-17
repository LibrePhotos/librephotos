use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};

pub const FILE_NAME: &str = "folder-access.json";

#[derive(Debug, PartialEq, Eq)]
pub struct Resumed {
    pub folder: String,
    pub stale: bool,
}

pub trait Scope: Send + Sync {
    fn create(&self, folder: &str) -> Result<Vec<u8>, String>;
    fn resume(&self, bookmark: &[u8]) -> Result<Resumed, String>;
    fn volume_mounted(&self, folder: &str) -> bool {
        volume_of(folder).is_none_or(|volume| is_mount_point(&volume))
    }
}

pub fn volume_of(folder: &str) -> Option<PathBuf> {
    let name = folder.strip_prefix("/Volumes/")?.split('/').next()?;
    (!name.is_empty()).then(|| Path::new("/Volumes").join(name))
}

#[cfg(unix)]
fn is_mount_point(dir: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    let device = |p: &Path| std::fs::metadata(p).map(|m| m.dev()).ok();
    match (device(dir), dir.parent().and_then(device)) {
        (Some(own), Some(parent)) => own != parent,
        _ => false,
    }
}

#[cfg(not(unix))]
fn is_mount_point(dir: &Path) -> bool {
    dir.is_dir()
}

pub const MAX_FAILED_STARTS: u32 = 10;
pub const FORGET_AFTER_MS: i64 = 30 * 24 * 60 * 60 * 1000;

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
struct Failed {
    starts: u32,
    since_ms: i64,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
struct Saved {
    folders: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    failed: BTreeMap<String, Failed>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Restored {
    pub folders: Vec<String>,
    pub unavailable: Vec<String>,
    pub forgotten: Vec<String>,
}

#[derive(Default)]
struct Grants {
    open: BTreeMap<String, String>,
    unresolved: BTreeMap<String, String>,
    failed: BTreeMap<String, Failed>,
}

impl Grants {
    fn saved(&self) -> Saved {
        let mut folders = self.unresolved.clone();
        folders.extend(self.open.clone());
        Saved {
            folders,
            failed: self.failed.clone(),
        }
    }
}

pub struct FolderAccess {
    file: Option<PathBuf>,
    scope: Option<Box<dyn Scope>>,
    grants: Mutex<Grants>,
}

fn load(file: &Path) -> Saved {
    std::fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Saved>(&bytes).ok())
        .unwrap_or_default()
}

fn save(file: &Path, saved: &Saved) -> Result<(), String> {
    let json = serde_json::to_vec_pretty(saved).map_err(|e| e.to_string())?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    let staged = file.with_extension("json.tmp");
    std::fs::File::create(&staged)
        .and_then(|mut f| {
            f.write_all(&json)?;
            f.sync_all()
        })
        .map_err(|e| format!("{}: {e}", staged.display()))?;
    std::fs::rename(&staged, file).map_err(|e| format!("{}: {e}", file.display()))
}

fn unix_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
}

impl FolderAccess {
    pub fn disabled() -> FolderAccess {
        FolderAccess {
            file: None,
            scope: None,
            grants: Mutex::new(Grants::default()),
        }
    }

    pub fn restore(file: PathBuf, scope: Box<dyn Scope>) -> (FolderAccess, Restored) {
        FolderAccess::restore_at(file, scope, unix_millis())
    }

    pub fn restore_at(
        file: PathBuf,
        scope: Box<dyn Scope>,
        now_ms: i64,
    ) -> (FolderAccess, Restored) {
        let mut restored = Restored::default();
        let mut grants = Grants::default();
        let saved = load(&file);
        let mut changed = false;
        for (folder, encoded) in saved.folders {
            let resumed = STANDARD
                .decode(&encoded)
                .map_err(|e| e.to_string())
                .and_then(|bookmark| scope.resume(&bookmark));
            let before = saved.failed.get(&folder).copied();
            changed |= before.is_some();
            match resumed {
                Ok(r) if r.stale || r.folder != folder => {
                    changed = true;
                    match scope.create(&r.folder) {
                        Ok(fresh) => {
                            grants.open.insert(r.folder.clone(), STANDARD.encode(fresh));
                        }
                        Err(_) => {
                            grants.open.insert(r.folder.clone(), encoded);
                        }
                    }
                    restored.folders.push(r.folder);
                }
                Ok(r) => {
                    grants.open.insert(r.folder.clone(), encoded);
                    restored.folders.push(r.folder);
                }
                Err(_) if !scope.volume_mounted(&folder) => {
                    grants.unresolved.insert(folder.clone(), encoded);
                    if let Some(f) = before {
                        grants.failed.insert(folder.clone(), f);
                    }
                    restored.unavailable.push(folder);
                }
                Err(_) => {
                    changed = true;
                    let failed = Failed {
                        starts: before.map_or(0, |f| f.starts) + 1,
                        since_ms: before.map_or(now_ms, |f| f.since_ms),
                    };
                    if failed.starts >= MAX_FAILED_STARTS
                        && now_ms - failed.since_ms >= FORGET_AFTER_MS
                    {
                        restored.forgotten.push(folder);
                    } else {
                        grants.unresolved.insert(folder.clone(), encoded);
                        grants.failed.insert(folder.clone(), failed);
                        restored.unavailable.push(folder);
                    }
                }
            }
        }
        if changed {
            let _ = save(&file, &grants.saved());
        }
        let access = FolderAccess {
            file: Some(file),
            scope: Some(scope),
            grants: Mutex::new(grants),
        };
        (access, restored)
    }

    pub fn remember(&self, folder: &str) -> Result<bool, String> {
        let (Some(file), Some(scope)) = (&self.file, &self.scope) else {
            return Ok(false);
        };
        let bookmark = scope.create(folder)?;
        let mut grants = self.grants.lock().unwrap();
        grants.unresolved.remove(folder);
        grants.failed.remove(folder);
        grants
            .open
            .insert(folder.to_string(), STANDARD.encode(bookmark));
        save(file, &grants.saved())?;
        Ok(true)
    }

    pub fn folders(&self) -> Vec<String> {
        self.grants.lock().unwrap().open.keys().cloned().collect()
    }
}

pub fn sandboxed() -> bool {
    std::env::var_os("APP_SANDBOX_CONTAINER_ID").is_some_and(|v| !v.is_empty())
}

#[cfg(target_os = "macos")]
pub fn system_scope() -> Option<Box<dyn Scope>> {
    sandboxed().then(|| Box::new(bookmarks::SecurityScoped) as Box<dyn Scope>)
}

#[cfg(not(target_os = "macos"))]
pub fn system_scope() -> Option<Box<dyn Scope>> {
    None
}

pub fn open(data_dir: Option<PathBuf>) -> (FolderAccess, Restored) {
    match (data_dir, system_scope()) {
        (Some(dir), Some(scope)) => FolderAccess::restore(dir.join(FILE_NAME), scope),
        _ => (FolderAccess::disabled(), Restored::default()),
    }
}

#[cfg(target_os = "macos")]
mod bookmarks {
    use objc2::rc::autoreleasepool;
    use objc2::runtime::Bool;
    use objc2_foundation::{
        NSData, NSString, NSURL, NSURLBookmarkCreationOptions, NSURLBookmarkResolutionOptions,
    };

    use super::{Resumed, Scope};

    pub struct SecurityScoped;

    impl Scope for SecurityScoped {
        fn create(&self, folder: &str) -> Result<Vec<u8>, String> {
            autoreleasepool(|_| {
                let url = NSURL::fileURLWithPath_isDirectory(&NSString::from_str(folder), true);
                url.bookmarkDataWithOptions_includingResourceValuesForKeys_relativeToURL_error(
                    NSURLBookmarkCreationOptions::WithSecurityScope,
                    None,
                    None,
                )
                .map(|data| data.to_vec())
                .map_err(|e| e.localizedDescription().to_string())
            })
        }

        fn resume(&self, bookmark: &[u8]) -> Result<Resumed, String> {
            autoreleasepool(|_| {
                let data = NSData::with_bytes(bookmark);
                let mut stale = Bool::NO;
                let url = unsafe {
                    NSURL::URLByResolvingBookmarkData_options_relativeToURL_bookmarkDataIsStale_error(
                        &data,
                        NSURLBookmarkResolutionOptions::WithSecurityScope,
                        None,
                        &mut stale,
                    )
                }
                .map_err(|e| e.localizedDescription().to_string())?;
                if !unsafe { url.startAccessingSecurityScopedResource() } {
                    return Err(crate::texts::tr(
                        "macOS refused access to the folder",
                        "macOS hat den Zugriff auf den Ordner verweigert",
                        "macOS a refusé l’accès au dossier",
                    )
                    .into());
                }
                let folder = url.path().ok_or("the bookmark has no path")?.to_string();
                Ok(Resumed {
                    folder,
                    stale: stale.as_bool(),
                })
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    #[derive(Default)]
    struct Fake {
        gone: Vec<String>,
        unmounted: Vec<String>,
        moved: Vec<(String, String)>,
        stale: Vec<String>,
        resumed: Arc<Mutex<Vec<String>>>,
    }

    impl Scope for Fake {
        fn create(&self, folder: &str) -> Result<Vec<u8>, String> {
            Ok(format!("bm:{folder}").into_bytes())
        }

        fn volume_mounted(&self, folder: &str) -> bool {
            !self
                .unmounted
                .iter()
                .any(|v| folder.starts_with(v.as_str()))
        }

        fn resume(&self, bookmark: &[u8]) -> Result<Resumed, String> {
            let text = String::from_utf8(bookmark.to_vec()).unwrap();
            let folder = text
                .strip_prefix("bm:")
                .ok_or("not a bookmark")?
                .to_string();
            if self.gone.contains(&folder) {
                return Err("gone".into());
            }
            self.resumed.lock().unwrap().push(folder.clone());
            let now = self
                .moved
                .iter()
                .find(|(from, _)| *from == folder)
                .map_or(folder.clone(), |(_, to)| to.clone());
            Ok(Resumed {
                stale: self.stale.contains(&folder),
                folder: now,
            })
        }
    }

    struct Scratch(PathBuf);

    impl Scratch {
        fn new(tag: &str) -> Scratch {
            let dir = std::env::temp_dir().join(format!(
                "lpview-access-{tag}-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_nanos()
            ));
            std::fs::create_dir_all(&dir).unwrap();
            Scratch(dir)
        }

        fn file(&self) -> PathBuf {
            self.0.join("data").join(FILE_NAME)
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn saved(file: &Path) -> serde_json::Value {
        serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap()
    }

    #[test]
    fn remembers_a_folder_and_resumes_it_on_the_next_start() {
        let s = Scratch::new("remember");
        let (access, restored) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        assert_eq!(restored, Restored::default());
        assert_eq!(access.remember("/Users/u/Photos/2024"), Ok(true));
        assert_eq!(access.remember("/Volumes/Card/DCIM"), Ok(true));
        assert_eq!(
            saved(&s.file())["folders"]["/Users/u/Photos/2024"],
            STANDARD.encode("bm:/Users/u/Photos/2024")
        );

        let fake = Fake::default();
        let resumed = fake.resumed.clone();
        let (access, restored) = FolderAccess::restore(s.file(), Box::new(fake));
        assert_eq!(
            restored.folders,
            ["/Users/u/Photos/2024", "/Volumes/Card/DCIM"]
        );
        assert!(restored.unavailable.is_empty());
        assert_eq!(
            *resumed.lock().unwrap(),
            ["/Users/u/Photos/2024", "/Volumes/Card/DCIM"]
        );
        assert_eq!(
            access.folders(),
            ["/Users/u/Photos/2024", "/Volumes/Card/DCIM"]
        );
    }

    #[test]
    fn keeps_folders_it_cannot_open_now_and_refreshes_stale_or_moved_ones() {
        let s = Scratch::new("stale");
        let (access, _) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        for folder in ["/a", "/b", "/c"] {
            access.remember(folder).unwrap();
        }
        let fake = Fake {
            gone: vec!["/a".into()],
            moved: vec![("/b".into(), "/b2".into())],
            stale: vec!["/c".into()],
            ..Fake::default()
        };
        let (access, restored) = FolderAccess::restore(s.file(), Box::new(fake));
        assert_eq!(restored.unavailable, ["/a"]);
        assert_eq!(restored.folders, ["/b2", "/c"]);
        assert_eq!(access.folders(), ["/b2", "/c"]);
        let json = saved(&s.file());
        let keys: Vec<_> = json["folders"]
            .as_object()
            .unwrap()
            .keys()
            .cloned()
            .collect();
        assert_eq!(keys, ["/a", "/b2", "/c"]);
        assert_eq!(json["folders"]["/b2"], STANDARD.encode("bm:/b2"));

        let (access, restored) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        assert!(restored.unavailable.is_empty());
        assert_eq!(access.folders(), ["/a", "/b2", "/c"]);
    }

    fn gone(folder: &str) -> Box<Fake> {
        Box::new(Fake {
            gone: vec![folder.into()],
            ..Fake::default()
        })
    }

    const DAY: i64 = 24 * 60 * 60 * 1000;

    #[test]
    fn forgets_a_folder_only_after_ten_failed_starts_over_thirty_days() {
        let s = Scratch::new("ten");
        let (access, _) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        access.remember("/a").unwrap();
        access.remember("/b").unwrap();
        for start in 0..20 {
            let (_, restored) = FolderAccess::restore_at(s.file(), gone("/a"), start);
            assert_eq!(restored.unavailable, ["/a"], "start {start}");
        }
        assert_eq!(saved(&s.file())["failed"]["/a"]["starts"], 20);
        let (_, restored) = FolderAccess::restore_at(s.file(), gone("/a"), 29 * DAY);
        assert_eq!(restored.unavailable, ["/a"]);
        let (access, restored) = FolderAccess::restore_at(s.file(), gone("/a"), 30 * DAY);
        assert_eq!(restored.forgotten, ["/a"]);
        assert_eq!(access.folders(), ["/b"]);
        let json = saved(&s.file());
        assert_eq!(json["folders"].as_object().unwrap().len(), 1);
        assert!(json.get("failed").is_none());
    }

    #[test]
    fn thirty_days_of_failures_alone_do_not_forget_a_folder() {
        let s = Scratch::new("thirty");
        let (access, _) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        access.remember("/a").unwrap();
        let (_, restored) = FolderAccess::restore_at(s.file(), gone("/a"), 0);
        assert_eq!(restored.unavailable, ["/a"]);
        let (_, restored) = FolderAccess::restore_at(s.file(), gone("/a"), 365 * DAY);
        assert_eq!(restored.unavailable, ["/a"]);
    }

    #[test]
    fn a_drive_that_is_not_plugged_in_never_counts() {
        let s = Scratch::new("unplugged");
        let (access, _) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        access.remember("/Volumes/Card/DCIM").unwrap();
        let unplugged = || {
            Box::new(Fake {
                gone: vec!["/Volumes/Card/DCIM".into()],
                unmounted: vec!["/Volumes/Card".into()],
                ..Fake::default()
            })
        };
        for start in 0..40 {
            let (_, restored) = FolderAccess::restore_at(s.file(), unplugged(), start * DAY);
            assert_eq!(
                restored.unavailable,
                ["/Volumes/Card/DCIM"],
                "start {start}"
            );
        }
        assert!(saved(&s.file()).get("failed").is_none());
        let (access, restored) =
            FolderAccess::restore_at(s.file(), Box::new(Fake::default()), 41 * DAY);
        assert_eq!(restored.folders, ["/Volumes/Card/DCIM"]);
        assert_eq!(access.folders(), ["/Volumes/Card/DCIM"]);
    }

    #[test]
    fn finds_the_volume_a_folder_is_on() {
        assert_eq!(
            volume_of("/Volumes/Card/DCIM/100"),
            Some(PathBuf::from("/Volumes/Card"))
        );
        assert_eq!(
            volume_of("/Volumes/Card"),
            Some(PathBuf::from("/Volumes/Card"))
        );
        assert_eq!(volume_of("/Users/u/Pictures"), None);
        assert_eq!(volume_of("/Volumes/"), None);
        assert!(Fake::default().volume_mounted("/Users/u/Pictures"));
        struct Real;
        impl Scope for Real {
            fn create(&self, _: &str) -> Result<Vec<u8>, String> {
                Err("no".into())
            }
            fn resume(&self, _: &[u8]) -> Result<Resumed, String> {
                Err("no".into())
            }
        }
        assert!(Real.volume_mounted("/Users/u/Pictures"));
        assert!(!Real.volume_mounted("/Volumes/lpview-no-such-volume/DCIM"));
        assert!(!is_mount_point(Path::new("/Volumes/lpview-no-such-volume")));
        #[cfg(unix)]
        {
            let left_behind = Scratch::new("mount-point");
            assert!(left_behind.0.is_dir());
            assert!(!is_mount_point(&left_behind.0));
            assert!(is_mount_point(Path::new("/dev")));
        }
    }

    #[test]
    fn a_folder_that_opens_again_starts_its_count_over() {
        let s = Scratch::new("recovers");
        let (access, _) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        access.remember("/a").unwrap();
        for start in 0..5 {
            FolderAccess::restore_at(s.file(), gone("/a"), start);
        }
        assert_eq!(saved(&s.file())["failed"]["/a"]["starts"], 5);
        let (_, restored) = FolderAccess::restore_at(s.file(), Box::new(Fake::default()), 6);
        assert_eq!(restored.folders, ["/a"]);
        assert!(saved(&s.file()).get("failed").is_none());
        for start in 7..15 {
            let (_, restored) = FolderAccess::restore_at(s.file(), gone("/a"), start);
            assert_eq!(restored.unavailable, ["/a"]);
        }
        assert_eq!(saved(&s.file())["failed"]["/a"]["since_ms"], 7);
    }

    #[test]
    fn picking_a_folder_again_replaces_a_bookmark_that_did_not_open() {
        let s = Scratch::new("again");
        let (access, _) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        access.remember("/a").unwrap();
        let fake = Fake {
            gone: vec!["/a".into()],
            ..Fake::default()
        };
        let (access, _) = FolderAccess::restore(s.file(), Box::new(fake));
        assert!(access.folders().is_empty());
        access.remember("/a").unwrap();
        assert_eq!(access.folders(), ["/a"]);
        assert_eq!(saved(&s.file())["folders"]["/a"], STANDARD.encode("bm:/a"));
    }

    #[test]
    fn a_damaged_file_starts_empty() {
        let s = Scratch::new("damaged");
        std::fs::create_dir_all(s.file().parent().unwrap()).unwrap();
        std::fs::write(s.file(), b"{not json").unwrap();
        let (access, restored) = FolderAccess::restore(s.file(), Box::new(Fake::default()));
        assert_eq!(restored, Restored::default());
        assert!(access.folders().is_empty());
    }

    #[test]
    fn outside_the_sandbox_nothing_is_remembered() {
        let access = FolderAccess::disabled();
        assert_eq!(access.remember("/anything"), Ok(false));
        assert!(access.folders().is_empty());
        let (access, restored) = open(Some(std::env::temp_dir()));
        assert_eq!(restored, Restored::default());
        assert_eq!(access.remember("/anything"), Ok(false));
        assert!(!sandboxed());
    }
}
