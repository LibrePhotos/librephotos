use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify::event::{Flag, ModifyKind, RenameMode};
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;

use super::FsEntry;
use super::files::{DirCache, is_within, normalize_dir, real_path, skip_dir, stat_one, walk_each};
use crate::xmp::files::{is_sidecar, videos_may_gain_or_lose_a_sidecar};

pub const QUIET: Duration = Duration::from_millis(350);
pub const MAX_WAIT: Duration = Duration::from_secs(2);

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Renamed {
    pub from: String,
    pub to: String,
    pub dir: bool,
}

#[derive(Serialize, Debug, Clone, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct FsChanges {
    pub root: String,
    pub created: Vec<FsEntry>,
    pub modified: Vec<FsEntry>,
    pub removed: Vec<String>,
    pub renamed: Vec<Renamed>,
    pub rescan: bool,
}

impl FsChanges {
    pub fn is_empty(&self) -> bool {
        self.created.is_empty()
            && self.modified.is_empty()
            && self.removed.is_empty()
            && self.renamed.is_empty()
            && !self.rescan
    }
}

#[derive(Default, Debug)]
pub struct Pending {
    touched: BTreeMap<PathBuf, bool>,
    renames: Vec<(PathBuf, PathBuf)>,
    rename_from: Option<PathBuf>,
    unpaired_names: Vec<PathBuf>,
    rescan: bool,
}

impl Pending {
    fn touch(&mut self, p: PathBuf, appeared: bool) {
        let e = self.touched.entry(p).or_insert(false);
        *e |= appeared;
    }

    fn rename(&mut self, from: PathBuf, to: PathBuf) {
        if let Some(r) = self.renames.iter_mut().find(|(_, t)| *t == from) {
            r.1 = to;
        } else if !self.renames.iter().any(|r| r.0 == from && r.1 == to) {
            self.renames.push((from, to));
        }
    }

    pub fn ingest(&mut self, ev: notify::Event) {
        if ev.need_rescan() {
            self.rescan = true;
            return;
        }
        let mut paths = ev.paths.into_iter();
        match ev.kind {
            EventKind::Access(_) => {}
            EventKind::Create(_) => paths.for_each(|p| self.touch(p, true)),
            EventKind::Modify(ModifyKind::Name(RenameMode::From)) => {
                if let Some(prev) = self.rename_from.take() {
                    self.touch(prev, false);
                }
                self.rename_from = paths.next();
            }
            EventKind::Modify(ModifyKind::Name(RenameMode::To)) => {
                for to in paths {
                    match self.rename_from.take() {
                        Some(from) => self.rename(from, to),
                        None => self.touch(to, true),
                    }
                }
            }
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)) => {
                if let (Some(from), Some(to)) = (paths.next(), paths.next()) {
                    self.rename(from, to);
                }
            }
            EventKind::Modify(ModifyKind::Name(RenameMode::Any)) => {
                self.unpaired_names.extend(paths);
            }
            _ => paths.for_each(|p| self.touch(p, false)),
        }
    }

    fn pair_names(&mut self) {
        let names = std::mem::take(&mut self.unpaired_names);
        let mut i = 0;
        while i < names.len() {
            let here = &names[i];
            match names.get(i + 1) {
                Some(next) if next != here && next.exists() && has_left(here, next) => {
                    self.rename(here.clone(), next.clone());
                    i += 2;
                }
                _ => {
                    self.touch(here.clone(), here.exists());
                    i += 1;
                }
            }
        }
    }

    pub fn resolve(mut self, root: &str) -> FsChanges {
        if let Some(from) = self.rename_from.take() {
            self.touch(from, false);
        }
        self.pair_names();
        crate::filelock::restore_orphans(&self.renames);
        let mut out = FsChanges {
            root: root.to_string(),
            rescan: self.rescan,
            ..Default::default()
        };
        let mut dirs = DirCache::default();
        let mut sidecars: Vec<PathBuf> = Vec::new();
        self.touched.retain(|p, _| {
            if is_sidecar(p) {
                sidecars.push(p.clone());
                false
            } else {
                true
            }
        });
        let mut created: BTreeMap<String, FsEntry> = BTreeMap::new();
        let mut modified: BTreeMap<String, FsEntry> = BTreeMap::new();
        let mut removed: HashSet<String> = HashSet::new();
        let inside = |p: &Path| watched(root, p);
        let pictures: Vec<PathBuf> = self
            .touched
            .iter()
            .filter(|(p, appeared)| **appeared || !p.exists())
            .map(|(p, _)| p)
            .chain(self.renames.iter().flat_map(|(from, to)| [from, to]))
            .filter(|p| inside(p) && videos_may_gain_or_lose_a_sidecar(p))
            .cloned()
            .collect();
        for (from, to) in std::mem::take(&mut self.renames) {
            self.touched.remove(&from);
            self.touched.remove(&to);
            if is_sidecar(&from) || is_sidecar(&to) {
                sidecars.extend([from, to].into_iter().filter(|p| is_sidecar(p)));
                continue;
            }
            let (from_in, to_in) = (inside(&from), inside(&to));
            let from_s = from.to_string_lossy().into_owned();
            let left = from_in && has_left(&from, &to);
            match std::fs::metadata(&to) {
                Ok(m) if to_in && left => {
                    let dir = m.is_dir();
                    if dir || stat_one(&to).is_some() {
                        out.renamed.push(Renamed {
                            from: from_s,
                            to: to.to_string_lossy().into_owned(),
                            dir,
                        });
                    } else {
                        removed.insert(from_s);
                    }
                }
                Ok(_) if to_in => {
                    if left {
                        removed.insert(from_s);
                    }
                    add_created(&mut created, &to);
                }
                _ => {
                    if left {
                        removed.insert(from_s);
                    }
                }
            }
        }
        for (p, appeared) in std::mem::take(&mut self.touched) {
            if !inside(&p) || p.as_os_str() == root {
                continue;
            }
            match std::fs::metadata(&p) {
                Ok(m) if m.is_dir() => {
                    if appeared {
                        add_created(&mut created, &p);
                    }
                }
                Ok(_) => {
                    if let Some(s) = stat_one(&p) {
                        if appeared {
                            created.insert(s.path.clone(), s.into());
                        } else {
                            modified.insert(s.path.clone(), s.into());
                        }
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                    removed.insert(p.to_string_lossy().into_owned());
                }
                Err(_) => {}
            }
        }
        let mut affected: Vec<PathBuf> = Vec::new();
        for sidecar in sidecars.iter().filter(|s| inside(s)) {
            affected.extend(dirs.media_of_sidecar(sidecar));
        }
        for picture in &pictures {
            affected.extend(dirs.videos_beside(picture));
        }
        for media in affected.iter().filter(|m| inside(m)) {
            if let Some(s) = stat_one(media) {
                modified.insert(s.path.clone(), s.into());
            }
        }
        modified.retain(|k, _| !created.contains_key(k));
        out.created = created.into_values().collect();
        out.modified = modified.into_values().collect();
        out.removed = removed.into_iter().collect();
        out.removed.sort();
        out
    }
}

fn has_left(from: &Path, to: &Path) -> bool {
    let respelled = || {
        from.to_string_lossy().to_lowercase() == to.to_string_lossy().to_lowercase()
            && real_path(from).is_some_and(|real| {
                real.file_name() == to.file_name() && Some(real) == real_path(to)
            })
    };
    !from.exists() || (from != to && respelled())
}

fn add_created(created: &mut BTreeMap<String, FsEntry>, p: &Path) {
    match std::fs::metadata(p) {
        Ok(m) if m.is_dir() => {
            let _ = walk_each(p, |s| {
                created.insert(s.path.clone(), s.into());
                true
            });
        }
        Ok(_) => {
            if let Some(s) = stat_one(p) {
                created.insert(s.path.clone(), s.into());
            }
        }
        Err(_) => {}
    }
}

pub fn rebase(p: PathBuf, real: &Path, root: &Path) -> PathBuf {
    match p.strip_prefix(real) {
        Ok(rest) if rest.as_os_str().is_empty() => root.to_path_buf(),
        Ok(rest) => root.join(rest),
        Err(_) => p,
    }
}

fn real_root(root: &str) -> Option<PathBuf> {
    let real = std::fs::canonicalize(root).ok()?;
    (cfg!(target_os = "macos") && real != Path::new(root)).then_some(real)
}

fn watched(root: &str, p: &Path) -> bool {
    let ps = p.to_string_lossy();
    if !is_within(&ps, root) {
        return false;
    }
    let rel = &ps[root.trim_end_matches(std::path::MAIN_SEPARATOR).len()..];
    let mut parts: Vec<&str> = rel.split(['/', '\\']).filter(|s| !s.is_empty()).collect();
    parts.pop();
    !parts.into_iter().any(skip_dir)
        && !p
            .file_name()
            .is_some_and(|n| p.is_dir() && skip_dir(&n.to_string_lossy()))
}

pub fn event_or_rescan(res: notify::Result<notify::Event>) -> notify::Event {
    res.unwrap_or_else(|_| notify::Event::new(EventKind::Other).set_flag(Flag::Rescan))
}

type Emit = Arc<dyn Fn(FsChanges) + Send + Sync>;

pub struct WatchService {
    watchers: Mutex<HashMap<String, RecommendedWatcher>>,
    tx: Sender<(String, notify::Event)>,
}

impl WatchService {
    pub fn new(
        quiet: Duration,
        max_wait: Duration,
        emit: impl Fn(FsChanges) + Send + Sync + 'static,
    ) -> WatchService {
        let (tx, rx) = channel();
        let emit: Emit = Arc::new(emit);
        let _ = std::thread::Builder::new()
            .name("lpview-fs-watch".into())
            .spawn(move || debounce_loop(rx, quiet, max_wait, emit));
        WatchService {
            watchers: Mutex::new(HashMap::new()),
            tx,
        }
    }

    pub fn watch(&self, root: &str) -> Result<String, String> {
        let root = normalize_dir(root);
        if !Path::new(&root).is_dir() {
            return Err(format!("{root} is not a folder"));
        }
        let tx = self.tx.clone();
        let name = root.clone();
        let real = real_root(&root);
        let mut w = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            let mut ev = event_or_rescan(res);
            if let Some(real) = &real {
                let shown = Path::new(&name);
                ev.paths = ev
                    .paths
                    .into_iter()
                    .map(|p| rebase(p, real, shown))
                    .collect();
            }
            let _ = tx.send((name.clone(), ev));
        })
        .map_err(|e| e.to_string())?;
        w.watch(Path::new(&root), RecursiveMode::Recursive)
            .map_err(|e| format!("{root}: {e}"))?;
        self.watchers.lock().unwrap().insert(root.clone(), w);
        Ok(root)
    }

    pub fn unwatch(&self, root: &str) -> bool {
        self.watchers
            .lock()
            .unwrap()
            .remove(&normalize_dir(root))
            .is_some()
    }
}

fn debounce_loop(
    rx: Receiver<(String, notify::Event)>,
    quiet: Duration,
    max_wait: Duration,
    emit: Emit,
) {
    let mut pending: HashMap<String, (Pending, Instant, Instant)> = HashMap::new();
    loop {
        let now = Instant::now();
        let due = |first: Instant, last: Instant| (last + quiet).min(first + max_wait);
        let next = pending.values().map(|(_, f, l)| due(*f, *l)).min();
        let got = match next {
            None => rx.recv().map_err(|_| RecvTimeoutError::Disconnected),
            Some(at) => rx.recv_timeout(at.saturating_duration_since(now)),
        };
        match got {
            Ok((root, ev)) => {
                let now = Instant::now();
                let slot = pending
                    .entry(root)
                    .or_insert_with(|| (Pending::default(), now, now));
                slot.0.ingest(ev);
                slot.2 = now;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        let now = Instant::now();
        let ready: Vec<String> = pending
            .iter()
            .filter(|(_, (_, f, l))| due(*f, *l) <= now)
            .map(|(r, _)| r.clone())
            .collect();
        for root in ready {
            if let Some((p, _, _)) = pending.remove(&root) {
                let changes = p.resolve(&root);
                if !changes.is_empty() {
                    emit(changes);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::tests::temp_dir;
    use notify::event::{CreateKind, DataChange, RemoveKind};

    fn ev(kind: EventKind, paths: &[&Path]) -> notify::Event {
        notify::Event {
            kind,
            paths: paths.iter().map(|p| p.to_path_buf()).collect(),
            attrs: Default::default(),
        }
    }

    fn names(entries: &[FsEntry]) -> Vec<&str> {
        entries.iter().map(|e| e.name.as_str()).collect()
    }

    #[test]
    fn a_photo_a_crash_left_under_its_backup_name_comes_back_instead_of_going() {
        let dir = temp_dir("orphan");
        let root = dir.to_string_lossy().into_owned();
        let photo = dir.join("a.jpg");
        let backup = dir.join("a.jpg.1-0.lpview-bak");
        std::fs::write(&backup, b"the photo").unwrap();
        std::fs::write(dir.join("a.jpg.1-0.lpview-tmp"), b"the edit").unwrap();
        let mut p = Pending::default();
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)),
            &[&photo, &backup],
        ));
        let out = p.resolve(&root);
        assert!(out.removed.is_empty(), "{:?}", out.removed);
        assert_eq!(std::fs::read(&photo).unwrap(), b"the photo");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn with_leftover_backup(tag: &str) -> (PathBuf, PathBuf) {
        let dir = temp_dir(tag);
        for name in ["a.jpg.1-0.lpview-bak", "a.jpg.1-0.lpview-tmp"] {
            std::fs::write(dir.join(name), b"old").unwrap();
        }
        let photo = dir.join("a.jpg");
        (dir, photo)
    }

    #[test]
    fn a_deleted_photo_with_a_leftover_backup_stays_deleted() {
        let (dir, photo) = with_leftover_backup("orphan-deleted");
        let mut p = Pending::default();
        p.ingest(ev(EventKind::Remove(RemoveKind::File), &[&photo]));
        let out = p.resolve(&dir.to_string_lossy());
        assert_eq!(out.removed, [photo.to_string_lossy().into_owned()]);
        assert!(!photo.exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_moved_photo_with_a_leftover_backup_is_not_copied_back() {
        let (dir, photo) = with_leftover_backup("orphan-moved");
        let moved = dir.join("b.jpg");
        std::fs::write(&moved, b"the photo").unwrap();
        let mut p = Pending::default();
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)),
            &[&photo, &moved],
        ));
        p.resolve(&dir.to_string_lossy());
        assert!(!photo.exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn resolves_a_batch_against_the_disk() {
        let dir = temp_dir("resolve");
        let root = dir.to_string_lossy().into_owned();
        let (a, b, c, gone, txt) = (
            dir.join("a.jpg"),
            dir.join("b.jpg"),
            dir.join("c.heic"),
            dir.join("gone.jpg"),
            dir.join("notes.txt"),
        );
        let moved_in = dir.join("Trip");
        std::fs::create_dir_all(&moved_in).unwrap();
        std::fs::write(moved_in.join("t1.cr3"), b"raw").unwrap();
        std::fs::write(moved_in.join("t2.jpg"), b"j").unwrap();
        std::fs::write(&b, b"bb").unwrap();
        std::fs::write(&c, b"c").unwrap();
        std::fs::write(&txt, b"t").unwrap();
        std::fs::create_dir_all(dir.join(".cache")).unwrap();
        std::fs::write(dir.join(".cache").join("h.jpg"), b"h").unwrap();
        let renamed_to = dir.join("renamed.jpg");
        std::fs::write(&renamed_to, b"r").unwrap();

        let mut p = Pending::default();
        p.ingest(ev(EventKind::Create(CreateKind::File), &[&a]));
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Data(DataChange::Any)),
            &[&b],
        ));
        p.ingest(ev(EventKind::Create(CreateKind::File), &[&c]));
        p.ingest(ev(EventKind::Modify(ModifyKind::Any), &[&c]));
        p.ingest(ev(EventKind::Remove(RemoveKind::File), &[&gone]));
        p.ingest(ev(EventKind::Create(CreateKind::File), &[&txt]));
        p.ingest(ev(EventKind::Create(CreateKind::Folder), &[&moved_in]));
        p.ingest(ev(
            EventKind::Create(CreateKind::File),
            &[&dir.join(".cache").join("h.jpg")],
        ));
        let old = dir.join("old.jpg");
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::From)),
            &[&old],
        ));
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::To)),
            &[&renamed_to],
        ));
        let sub_from = dir.join("Old folder");
        let sub_to = dir.join("New folder");
        std::fs::create_dir_all(&sub_to).unwrap();
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)),
            &[&sub_from, &sub_to],
        ));
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)),
            &[&sub_from, &sub_to],
        ));
        let outside = temp_dir("resolve-outside").join("x.jpg");
        std::fs::write(&outside, b"x").unwrap();
        let was_inside = dir.join("x.jpg");
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)),
            &[&was_inside, &outside],
        ));
        p.ingest(ev(EventKind::Access(notify::event::AccessKind::Any), &[&b]));

        let out = p.resolve(&root);
        assert_eq!(out.root, root);
        assert_eq!(
            names(&out.created),
            ["t1.cr3", "t2.jpg", "c.heic"],
            "by path: Trip/ before c.heic"
        );
        assert_eq!(names(&out.modified), ["b.jpg"]);
        assert_eq!(out.modified[0].size, 2);
        let mut removed = vec![
            a.to_string_lossy().into_owned(),
            gone.to_string_lossy().into_owned(),
            was_inside.to_string_lossy().into_owned(),
        ];
        removed.sort();
        assert_eq!(out.removed, removed);
        assert_eq!(
            out.renamed,
            [
                Renamed {
                    from: old.to_string_lossy().into_owned(),
                    to: renamed_to.to_string_lossy().into_owned(),
                    dir: false
                },
                Renamed {
                    from: sub_from.to_string_lossy().into_owned(),
                    to: sub_to.to_string_lossy().into_owned(),
                    dir: true
                },
            ]
        );
        let json = serde_json::to_value(&out).unwrap();
        let keys: Vec<_> = json.as_object().unwrap().keys().cloned().collect();
        assert_eq!(
            keys,
            [
                "created", "modified", "removed", "renamed", "rescan", "root"
            ]
        );
        assert!(json["created"][0]["mtimeMs"].is_i64());
        std::fs::remove_dir_all(&dir).unwrap();
        std::fs::remove_dir_all(outside.parent().unwrap()).unwrap();
    }

    #[test]
    fn a_photo_that_comes_or_goes_reports_the_video_beside_it() {
        let dir = temp_dir("sidecar-video-events");
        let root = dir.to_string_lossy().into_owned();
        for name in ["a.jpg", "a.mp4", "b.mp4", "c.mp4", "c.jpg", "d.mp4"] {
            std::fs::write(dir.join(name), b"x").unwrap();
        }
        for name in ["a.xmp", "b.xmp", "c.xmp"] {
            std::fs::write(dir.join(name), b"<x/>").unwrap();
        }
        let mut p = Pending::default();
        p.ingest(ev(
            EventKind::Create(CreateKind::File),
            &[&dir.join("a.jpg")],
        ));
        p.ingest(ev(
            EventKind::Remove(RemoveKind::File),
            &[&dir.join("b.jpg")],
        ));
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Data(DataChange::Any)),
            &[&dir.join("c.jpg")],
        ));
        p.ingest(ev(
            EventKind::Remove(RemoveKind::File),
            &[&dir.join("d.jpg")],
        ));
        let out = p.resolve(&root);
        assert_eq!(names(&out.modified), ["a.mp4", "b.mp4", "c.jpg"]);
        let sidecars: Vec<_> = out
            .modified
            .iter()
            .map(|f| f.sidecar_ms.is_some())
            .collect();
        assert_eq!(sidecars, [false, true, true]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_changed_sidecar_reports_its_picture_as_modified() {
        let dir = temp_dir("sidecar-events");
        let root = dir.to_string_lossy().into_owned();
        let (a, b, c) = (dir.join("a.jpg"), dir.join("b.NEF"), dir.join("c.jpg"));
        for p in [&a, &b, &c] {
            std::fs::write(p, b"x").unwrap();
        }
        std::fs::write(dir.join("a.xmp"), b"<x/>").unwrap();
        std::fs::write(dir.join("b.NEF.xmp"), b"<x/>").unwrap();
        let mut p = Pending::default();
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Data(DataChange::Any)),
            &[&dir.join("a.xmp")],
        ));
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)),
            &[&dir.join("b.NEF.xmp.lpview-tmp"), &dir.join("b.NEF.xmp")],
        ));
        p.ingest(ev(
            EventKind::Remove(RemoveKind::File),
            &[&dir.join("c.xmp")],
        ));
        let out = p.resolve(&root);
        assert_eq!(names(&out.modified), ["a.jpg", "b.NEF", "c.jpg"]);
        assert!(out.created.is_empty() && out.renamed.is_empty());
        assert!(out.removed.is_empty(), "{:?}", out.removed);
        assert!(out.modified[0].sidecar_ms.is_some());
        assert_eq!(out.modified[2].sidecar_ms, None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn lost_events_and_watcher_errors_ask_for_a_rescan() {
        let mut p = Pending::default();
        p.ingest(event_or_rescan(Err(notify::Error::generic("gone"))));
        let out = p.resolve("C:\\Pics");
        assert!(out.rescan && !out.is_empty());
        let mut p = Pending::default();
        p.ingest(notify::Event::new(EventKind::Other).set_flag(Flag::Rescan));
        assert!(p.resolve("C:\\Pics").rescan);
        assert!(Pending::default().resolve("C:\\Pics").is_empty());
    }

    #[test]
    fn names_changed_one_by_one_pair_up_into_renames() {
        let dir = temp_dir("names");
        let root = dir.to_string_lossy().into_owned();
        let (a, b, c, d) = (
            dir.join("a.jpg"),
            dir.join("b.jpg"),
            dir.join("c.jpg"),
            dir.join("d.jpg"),
        );
        std::fs::write(&b, b"1").unwrap();
        std::fs::write(&c, b"2").unwrap();
        let name = EventKind::Modify(ModifyKind::Name(RenameMode::Any));
        let mut p = Pending::default();
        p.ingest(ev(name, &[&a]));
        p.ingest(ev(name, &[&b]));
        p.ingest(ev(name, &[&c]));
        p.ingest(ev(name, &[&d]));
        let out = p.resolve(&root);
        assert_eq!(
            out.renamed,
            [Renamed {
                from: a.to_string_lossy().into_owned(),
                to: b.to_string_lossy().into_owned(),
                dir: false
            }]
        );
        let created: Vec<_> = out.created.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(created, ["c.jpg"]);
        assert_eq!(out.removed, [d.to_string_lossy().into_owned()]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn ignores_case(dir: &Path) -> bool {
        std::fs::write(dir.join("case.probe"), b"").unwrap();
        let ignored = dir.join("CASE.PROBE").exists();
        std::fs::remove_file(dir.join("case.probe")).unwrap();
        ignored
    }

    fn renamed(from: &Path, to: &Path, dir: bool) -> Renamed {
        Renamed {
            from: from.to_string_lossy().into_owned(),
            to: to.to_string_lossy().into_owned(),
            dir,
        }
    }

    #[test]
    fn a_name_that_changes_only_its_case_is_a_rename() {
        let dir = temp_dir("case");
        if !ignores_case(&dir) {
            return;
        }
        let root = dir.to_string_lossy().into_owned();
        let (before, after) = (dir.join("a.jpg"), dir.join("A.JPG"));
        let (trip, named) = (dir.join("trip"), dir.join("Trip"));
        std::fs::write(&after, b"a").unwrap();
        std::fs::create_dir_all(&named).unwrap();
        std::fs::write(named.join("t.jpg"), b"t").unwrap();
        let expected = [
            renamed(&before, &after, false),
            renamed(&trip, &named, true),
        ];
        for mode in [RenameMode::Both, RenameMode::Any] {
            let mut p = Pending::default();
            for (from, to) in [(&before, &after), (&trip, &named)] {
                p.ingest(ev(EventKind::Modify(ModifyKind::Name(mode)), &[from, to]));
            }
            let out = p.resolve(&root);
            assert_eq!(out.renamed, expected);
            assert!(out.created.is_empty() && out.removed.is_empty());
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_rename_that_was_undone_since_is_none() {
        let dir = temp_dir("case-undone");
        let (before, after) = (dir.join("a.jpg"), dir.join("A.JPG"));
        std::fs::write(&before, b"a").unwrap();
        let mut p = Pending::default();
        p.ingest(ev(
            EventKind::Modify(ModifyKind::Name(RenameMode::Both)),
            &[&before, &after],
        ));
        assert!(p.resolve(&dir.to_string_lossy()).renamed.is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_real_watcher_reports_a_changed_case_as_a_rename() {
        let dir = temp_dir("watcher-case");
        if !ignores_case(&dir) {
            return;
        }
        std::fs::write(dir.join("a.jpg"), b"1").unwrap();
        std::fs::create_dir_all(dir.join("trip")).unwrap();
        std::fs::write(dir.join("trip").join("t.jpg"), b"t").unwrap();
        std::thread::sleep(Duration::from_millis(1500));
        let (tx, rx) = std::sync::mpsc::channel();
        let svc = WatchService::new(
            Duration::from_millis(150),
            Duration::from_secs(2),
            move |c| _ = tx.send(c),
        );
        svc.watch(dir.to_str().unwrap()).unwrap();
        std::thread::sleep(Duration::from_millis(300));
        for (from, to, is_dir) in [("a.jpg", "A.JPG", false), ("trip", "Trip", true)] {
            let (from, to) = (dir.join(from), dir.join(to));
            std::fs::rename(&from, &to).unwrap();
            let expected = renamed(&from, &to, is_dir);
            let until = Instant::now() + Duration::from_secs(10);
            let mut seen = Vec::new();
            while !seen.contains(&expected) {
                let left = until.saturating_duration_since(Instant::now());
                let batch = rx.recv_timeout(left);
                assert!(batch.is_ok(), "{expected:?} is not among {seen:?}");
                let batch: FsChanges = batch.unwrap();
                assert!(batch.removed.is_empty(), "{:?}", batch.removed);
                seen.extend(batch.renamed);
            }
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn events_under_a_symlinked_root_come_back_under_the_root_that_was_watched() {
        let real = Path::new("/private/var/folders/x/T/lib");
        let root = Path::new("/var/folders/x/T/lib");
        assert_eq!(
            rebase(real.join("a").join("b.jpg"), real, root),
            root.join("a").join("b.jpg")
        );
        assert_eq!(rebase(real.to_path_buf(), real, root), root);
        assert_eq!(
            rebase(PathBuf::from("/elsewhere/c.jpg"), real, root),
            PathBuf::from("/elsewhere/c.jpg")
        );
    }

    #[test]
    fn a_real_watcher_reports_one_debounced_batch() {
        let dir = temp_dir("watcher");
        let (tx, rx) = std::sync::mpsc::channel();
        let svc = WatchService::new(
            Duration::from_millis(150),
            Duration::from_secs(2),
            move |c| tx.send(c).unwrap(),
        );
        let root = svc.watch(dir.to_str().unwrap()).unwrap();
        assert!(svc.watch(dir.join("nope").to_str().unwrap()).is_err());
        std::thread::sleep(Duration::from_millis(100));
        std::fs::write(dir.join("one.jpg"), b"1").unwrap();
        std::fs::write(dir.join("two.png"), b"2").unwrap();
        std::fs::write(dir.join("skip.txt"), b"3").unwrap();
        let first = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert_eq!(first.root, root);
        let mut got: Vec<_> = first
            .created
            .iter()
            .chain(&first.modified)
            .map(|e| e.name.clone())
            .collect();
        got.sort();
        got.dedup();
        assert_eq!(got, ["one.jpg", "two.png"]);
        assert!(
            rx.recv_timeout(Duration::from_millis(400)).is_err(),
            "one batch"
        );

        std::fs::rename(dir.join("one.jpg"), dir.join("uno.jpg")).unwrap();
        std::fs::remove_file(dir.join("two.png")).unwrap();
        let second = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert_eq!(
            second.renamed,
            [Renamed {
                from: dir.join("one.jpg").to_string_lossy().into_owned(),
                to: dir.join("uno.jpg").to_string_lossy().into_owned(),
                dir: false
            }]
        );
        assert_eq!(
            second.removed,
            [dir.join("two.png").to_string_lossy().into_owned()]
        );
        assert!(svc.unwatch(&root));
        std::thread::sleep(Duration::from_millis(100));
        std::fs::write(dir.join("after.jpg"), b"x").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(600)).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
