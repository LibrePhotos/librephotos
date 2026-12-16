pub mod files;
pub mod watch;

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

use serde::Serialize;

use crate::formats::FileKind;
use crate::info::Unread;
pub use files::gone_from;
use files::{FileStat, Visit, stat_one, taken_ms, walk_since};
use std::collections::{HashMap, HashSet};

pub const WALK_BATCH: usize = 500;
pub const META_THREADS: usize = 4;
pub const MAX_PATHS: usize = 4096;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub path: String,
    pub folder: String,
    pub name: String,
    pub size: i64,
    pub mtime_ms: i64,
    pub sidecar_ms: Option<i64>,
    pub kind: FileKind,
}

impl From<FileStat> for FsEntry {
    fn from(s: FileStat) -> Self {
        FsEntry {
            path: s.path,
            folder: s.folder,
            name: s.name,
            size: s.size,
            mtime_ms: s.mtime,
            sidecar_ms: s.sidecar_ms,
            kind: s.kind,
        }
    }
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WalkBatch {
    pub files: Vec<FsEntry>,
    pub dirs: Vec<DirStamp>,
    pub done: bool,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DirStamp {
    pub path: String,
    pub mtime_ms: i64,
    pub skipped: bool,
}

pub fn walk(
    root: &Path,
    batch: usize,
    since: Option<&HashMap<String, i64>>,
    mut send: impl FnMut(WalkBatch) -> bool,
) -> Result<usize, String> {
    let since = since.filter(|_| files::folder_mtimes_reliable(root));
    let mut buf = Vec::with_capacity(batch);
    let mut dirs = Vec::new();
    let mut total = 0;
    let mut open = true;
    walk_since(root, since, |v| {
        match v {
            Visit::File(s) => {
                buf.push(FsEntry::from(s));
                total += 1;
            }
            Visit::Dir {
                path,
                mtime,
                skipped,
            } => dirs.push(DirStamp {
                path,
                mtime_ms: mtime,
                skipped,
            }),
        }
        if buf.len() >= batch {
            open = send(WalkBatch {
                files: std::mem::replace(&mut buf, Vec::with_capacity(batch)),
                dirs: std::mem::take(&mut dirs),
                done: false,
            });
        }
        open
    })
    .map_err(|e| format!("{}: {e}", root.display()))?;
    if open {
        send(WalkBatch {
            files: buf,
            dirs,
            done: true,
        });
    }
    Ok(total)
}

pub fn stat(path: &str) -> Option<FsEntry> {
    stat_one(Path::new(path)).map(FsEntry::from)
}

pub fn stat_many(paths: &[String]) -> Vec<Option<FsEntry>> {
    files::stat_many(paths)
        .into_iter()
        .map(|s| s.map(FsEntry::from))
        .collect()
}

#[derive(Serialize, Debug, Clone, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct FileMeta {
    pub path: String,
    pub format: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub taken_at: Option<String>,
    pub taken_ms: Option<i64>,
    pub camera_make: Option<String>,
    pub camera_model: Option<String>,
    pub camera: Option<String>,
    pub lens: Option<String>,
    pub iso: Option<u32>,
    pub aperture: Option<f64>,
    pub focal_length: Option<f64>,
    pub focal_length_35mm: Option<u32>,
    pub shutter_seconds: Option<f64>,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub duration_ms: Option<u64>,
    pub unread: Option<Unread>,
    pub rating: Option<u8>,
    pub caption: Option<String>,
    pub keywords: Vec<String>,
    pub subsec: Option<String>,
    pub serial: Option<String>,
    pub image_number: Option<i64>,
    pub burst_mode: Option<i64>,
    pub continuous_drive: Option<i64>,
    pub sequence_number: Option<i64>,
}

fn camera_label(make: Option<&str>, model: Option<&str>) -> Option<String> {
    match (make, model) {
        (Some(make), Some(model)) if model.to_lowercase().starts_with(&make.to_lowercase()) => {
            Some(model.to_string())
        }
        (Some(make), Some(model)) => Some(format!("{make} {model}")),
        (a, b) => a.or(b).map(str::to_string),
    }
}

fn unread(path: &str) -> FileMeta {
    FileMeta {
        path: path.to_string(),
        unread: Some(Unread::File),
        ..FileMeta::default()
    }
}

pub fn file_meta(path: &str) -> FileMeta {
    let Ok(info) = crate::info::image_info(path) else {
        return unread(path);
    };
    FileMeta {
        unread: info.unread,
        duration_ms: info.duration_ms,
        path: path.to_string(),
        camera: camera_label(info.camera_make.as_deref(), info.camera_model.as_deref()),
        format: info.format,
        width: info.width,
        height: info.height,
        taken_ms: info.taken_at.as_deref().and_then(taken_ms),
        taken_at: info.taken_at,
        camera_make: info.camera_make,
        camera_model: info.camera_model,
        lens: info.exif_lens,
        iso: info.iso.filter(|&v| v > 0),
        aperture: info.aperture,
        focal_length: info.focal_mm,
        focal_length_35mm: info.focal_35mm,
        shutter_seconds: info.exposure_s,
        lat: info.gps.map(|g| g.lat),
        lon: info.gps.map(|g| g.lon),
        rating: info.rating,
        caption: info.caption,
        keywords: info.keywords,
        subsec: info.subsec,
        serial: info.serial,
        image_number: info.image_number,
        burst_mode: info.burst.burst_mode,
        continuous_drive: info.burst.continuous_drive,
        sequence_number: info.burst.sequence_number,
    }
}

fn volume_of(path: &str) -> PathBuf {
    Path::new(path)
        .components()
        .take_while(|c| matches!(c, Component::Prefix(_) | Component::RootDir))
        .collect()
}

#[derive(Default)]
struct GoneVolumes(Mutex<HashSet<PathBuf>>);

impl GoneVolumes {
    fn read(&self, path: &str) -> Option<FileMeta> {
        let volume = volume_of(path);
        if self.0.lock().is_ok_and(|gone| gone.contains(&volume)) {
            return Some(unread(path));
        }
        let meta = catch_unwind(AssertUnwindSafe(|| file_meta(path))).ok()?;
        if meta.unread.is_some()
            && !volume.as_os_str().is_empty()
            && !volume.is_dir()
            && let Ok(mut gone) = self.0.lock()
        {
            gone.insert(volume);
        }
        Some(meta)
    }
}

pub fn read_metadata(paths: &[String]) -> Vec<Option<FileMeta>> {
    let next = AtomicUsize::new(0);
    let gone = GoneVolumes::default();
    let mut out: Vec<Option<FileMeta>> = vec![None; paths.len()];
    std::thread::scope(|s| {
        let workers: Vec<_> = (0..META_THREADS.min(paths.len()))
            .map(|_| {
                s.spawn(|| {
                    let mut mine = Vec::new();
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        let Some(path) = paths.get(i) else { break };
                        mine.push((i, gone.read(path)));
                    }
                    mine
                })
            })
            .collect();
        for w in workers {
            for (i, m) in w.join().unwrap_or_default() {
                out[i] = m;
            }
        }
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    pub(crate) fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lpview-seam-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn walks_in_batches() {
        let dir = temp_dir("walk");
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        std::fs::create_dir_all(dir.join(".hidden")).unwrap();
        for i in 0..7 {
            std::fs::write(dir.join("sub").join(format!("{i}.jpg")), b"x").unwrap();
        }
        std::fs::write(dir.join("notes.txt"), b"x").unwrap();
        std::fs::write(dir.join(".hidden").join("h.jpg"), b"x").unwrap();
        std::fs::write(dir.join("clip.MP4"), b"xyz").unwrap();
        let mut batches = Vec::new();
        let n = walk(&dir, 3, None, |b| {
            batches.push(b);
            true
        })
        .unwrap();
        assert_eq!(n, 8);
        let sizes: Vec<_> = batches.iter().map(|b| (b.files.len(), b.done)).collect();
        assert_eq!(sizes, [(3, false), (3, false), (2, true)]);
        let clip = batches
            .iter()
            .flat_map(|b| &b.files)
            .find(|f| f.name == "clip.MP4")
            .unwrap();
        assert_eq!(clip.kind, FileKind::Video);
        assert_eq!(clip.size, 3);
        assert_eq!(clip.folder, dir.to_string_lossy());
        let json = serde_json::to_value(clip).unwrap();
        let keys: Vec<_> = json.as_object().unwrap().keys().cloned().collect();
        assert_eq!(
            keys,
            [
                "folder",
                "kind",
                "mtimeMs",
                "name",
                "path",
                "sidecarMs",
                "size"
            ]
        );
        assert!(json["sidecarMs"].is_null());
        assert_eq!(json["kind"], "video");

        let mut calls = 0;
        walk(&dir, 3, None, |_| {
            calls += 1;
            false
        })
        .unwrap();
        assert_eq!(calls, 1);
        assert!(walk(&dir.join("missing"), 3, None, |_| true).is_err());

        assert_eq!(
            stat(clip.path.as_str()).map(|e| e.size),
            Some(3),
            "stat agrees with the walk"
        );
        assert_eq!(stat(dir.join("notes.txt").to_str().unwrap()), None);
        assert_eq!(stat(dir.to_str().unwrap()), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    pub(crate) fn touch_at(path: &Path, ms: u64) {
        let f = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
            .unwrap();
        f.set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_millis(ms))
            .unwrap();
    }

    #[test]
    fn walk_and_stat_carry_the_sidecar_time() {
        let dir = temp_dir("sidecar");
        for name in ["a.jpg", "b.CR3", "c.jpg", "d.jpg"] {
            touch_at(&dir.join(name), 1_000_000);
        }
        touch_at(&dir.join("a.xmp"), 2_000_000);
        touch_at(&dir.join("b.CR3.xmp"), 3_000_000);
        touch_at(&dir.join("other.xmp"), 4_000_000);
        let mut got = Vec::new();
        walk(&dir, 10, None, |b| {
            got.extend(b.files.into_iter().map(|f| (f.name, f.sidecar_ms)));
            true
        })
        .unwrap();
        got.sort();
        assert_eq!(
            got,
            [
                ("a.jpg".to_string(), Some(2_000_000)),
                ("b.CR3".to_string(), Some(3_000_000)),
                ("c.jpg".to_string(), None),
                ("d.jpg".to_string(), None),
            ]
        );
        assert_eq!(
            stat(dir.join("a.jpg").to_str().unwrap()).and_then(|e| e.sidecar_ms),
            Some(2_000_000)
        );
        assert_eq!(
            stat(dir.join("c.jpg").to_str().unwrap()).map(|e| e.sidecar_ms),
            Some(None)
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn walk_and_stat_agree_on_the_sidecar_of_a_video_beside_a_photo() {
        let dir = temp_dir("sidecar-video");
        for name in ["a.jpg", "a.mp4", "b.MOV", "b.HEIC", "c.mp4"] {
            touch_at(&dir.join(name), 1_000_000);
        }
        for (name, ms) in [("a.xmp", 2), ("b.xmp", 3), ("b.MOV.xmp", 4), ("c.xmp", 5)] {
            touch_at(&dir.join(name), ms * 1_000_000);
        }
        let path = |name: &str| dir.join(name).to_string_lossy().into_owned();
        let expected = [
            ("a.jpg", Some(2_000_000)),
            ("a.mp4", None),
            ("b.HEIC", Some(3_000_000)),
            ("b.MOV", Some(4_000_000)),
            ("c.mp4", Some(5_000_000)),
        ];
        let mut walked = Vec::new();
        walk(&dir, 10, None, |b| {
            walked.extend(b.files.into_iter().map(|f| (f.name, f.sidecar_ms)));
            true
        })
        .unwrap();
        walked.sort();
        assert_eq!(
            walked,
            expected.map(|(name, ms)| (name.to_string(), ms)).to_vec()
        );
        let listed = crate::listing::list_folder(dir.to_str().unwrap()).unwrap();
        for (name, ms) in expected {
            assert_eq!(stat(&path(name)).unwrap().sidecar_ms, ms, "{name}");
            let entry = listed.files.iter().find(|f| f.name == name).unwrap();
            assert_eq!(entry.sidecar_ms, ms, "{name}");
        }
        let many: Vec<String> = (0..files::LISTING_MIN).map(|_| path("a.mp4")).collect();
        assert_eq!(stat_many(&many)[0].as_ref().unwrap().sidecar_ms, None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn stat_names_the_file_on_disk_and_nothing_else() {
        let dir = temp_dir("case");
        std::fs::write(dir.join("Photo.JPG"), b"x").unwrap();
        std::fs::write(dir.join("Photo.xmp"), b"<x/>").unwrap();
        let asked = dir.join("photo.jpg").to_string_lossy().into_owned();
        let exact = dir.join("Photo.JPG").to_string_lossy().into_owned();
        let gone = dir.join("other.jpg").to_string_lossy().into_owned();
        let got = stat_many(&[asked.clone(), exact.clone(), gone]);
        let name = |i: usize| got[i].as_ref().map(|e| e.name.clone());
        if std::fs::metadata(&asked).is_ok() {
            assert_eq!(name(0).as_deref(), Some("Photo.JPG"));
            assert_eq!(got[0].as_ref().map(|e| e.path.clone()), Some(exact.clone()));
        } else {
            assert_eq!(name(0), None);
        }
        assert_eq!(name(1).as_deref(), Some("Photo.JPG"));
        assert!(got[1].as_ref().is_some_and(|e| e.sidecar_ms.is_some()));
        assert!(got[2].is_none());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn stat_names_folders_and_non_ascii_names_as_on_disk() {
        let dir = temp_dir("realpath");
        let trip = dir.join("Trip");
        std::fs::create_dir_all(&trip).unwrap();
        std::fs::write(trip.join("a.jpg"), b"x").unwrap();
        std::fs::write(trip.join("\u{c4}rger.jpg"), b"x").unwrap();
        let asked = |p: &str| dir.join("trip").join(p).to_string_lossy().into_owned();
        let many: Vec<String> = (0..files::LISTING_MIN)
            .map(|_| asked("a.jpg"))
            .chain([asked("\u{e4}rger.jpg")])
            .collect();
        let insensitive = std::fs::metadata(asked("a.jpg")).is_ok();
        let all = stat_many(&many);
        let batched = vec![all[0].clone(), all[files::LISTING_MIN].clone()];
        let single = vec![stat(&asked("a.jpg")), stat(&asked("\u{e4}rger.jpg"))];
        for got in [single, batched] {
            if insensitive {
                assert_eq!(
                    got[0].as_ref().map(|e| e.path.clone()),
                    Some(trip.join("a.jpg").to_string_lossy().into_owned())
                );
                assert_eq!(
                    got[1].as_ref().map(|e| e.name.clone()),
                    Some("\u{c4}rger.jpg".to_string())
                );
                assert_eq!(
                    got[1].as_ref().map(|e| e.folder.clone()),
                    Some(trip.to_string_lossy().into_owned())
                );
            } else {
                assert!(got[0].is_none() && got[1].is_none());
            }
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_walk_given_folder_times_skips_the_files_of_unchanged_folders() {
        let dir = temp_dir("since");
        std::fs::create_dir_all(dir.join("same")).unwrap();
        std::fs::create_dir_all(dir.join("new")).unwrap();
        std::fs::write(dir.join("same").join("a.jpg"), b"x").unwrap();
        std::fs::write(dir.join("new").join("b.jpg"), b"x").unwrap();
        let mut stamps = HashMap::new();
        walk(&dir, 10, None, |b| {
            stamps.extend(b.dirs.into_iter().map(|d| (d.path, d.mtime_ms)));
            true
        })
        .unwrap();
        stamps.insert(dir.join("new").to_string_lossy().into_owned(), -1);
        let mut files = Vec::new();
        let mut skipped = Vec::new();
        walk(&dir, 10, Some(&stamps), |b| {
            files.extend(b.files.into_iter().map(|f| f.name));
            skipped.extend(b.dirs.into_iter().filter(|d| d.skipped).map(|d| d.path));
            true
        })
        .unwrap();
        assert_eq!(files, ["b.jpg"]);
        skipped.sort();
        let mut want = vec![
            dir.to_string_lossy().into_owned(),
            dir.join("same").to_string_lossy().into_owned(),
        ];
        want.sort();
        assert_eq!(skipped, want);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn a_junction_keeps_its_own_spelling() {
        let dir = temp_dir("junction");
        let target = dir.join("data").join("Photos");
        std::fs::create_dir_all(target.join("Trip")).unwrap();
        std::fs::write(target.join("Trip").join("a.jpg"), b"x").unwrap();
        std::fs::create_dir_all(dir.join("lib")).unwrap();
        let link = dir.join("lib").join("photos");
        let made = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&link)
            .arg(&target)
            .output()
            .is_ok_and(|o| o.status.success());
        if made {
            let asked = link.join("trip").join("a.jpg");
            let got = stat(asked.to_str().unwrap()).map(|e| e.path);
            assert_eq!(
                got,
                Some(
                    link.join("Trip")
                        .join("a.jpg")
                        .to_string_lossy()
                        .into_owned()
                )
            );
            std::fs::remove_dir(&link).unwrap();
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn folder_times_count_on_the_test_volume() {
        assert!(files::folder_mtimes_reliable(&std::env::temp_dir()));
    }

    #[test]
    fn reads_metadata_in_order() {
        let corpus = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../../desktop-test-corpus/testfiles/protected");
        let mut paths: Vec<String> = std::fs::read_dir(&corpus)
            .map(|d| {
                d.flatten()
                    .map(|e| e.path())
                    .filter(|p| p.to_string_lossy().ends_with("-unsplash.jpg"))
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        paths.sort();
        paths.truncate(6);
        paths.insert(0, "C:/does/not/exist.jpg".into());
        let metas = read_metadata(&paths);
        assert_eq!(metas.len(), paths.len());
        assert_eq!(metas[0], Some(unread(&paths[0])));
        for (p, m) in paths.iter().zip(&metas).skip(1) {
            let m = m.as_ref().expect("a corpus JPEG has metadata");
            assert_eq!(&m.path, p);
            assert_eq!(m.format, "JPEG");
            assert!(m.width.is_some() && m.height.is_some());
            assert_eq!(m.taken_ms, m.taken_at.as_deref().and_then(taken_ms));
        }
        assert!(read_metadata(&[]).is_empty());
    }

    #[test]
    fn camera_labels() {
        assert_eq!(
            camera_label(Some("Canon"), Some("Canon EOS R5")).as_deref(),
            Some("Canon EOS R5")
        );
        assert_eq!(
            camera_label(Some("SONY"), Some("ILCE-7M3")).as_deref(),
            Some("SONY ILCE-7M3")
        );
        assert_eq!(camera_label(None, Some("X")).as_deref(), Some("X"));
        assert_eq!(camera_label(None, None), None);
    }
}
