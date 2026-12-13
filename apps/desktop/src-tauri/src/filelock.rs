use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Condvar, Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

static HELD: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
static FREED: Condvar = Condvar::new();
static TEMP_SEQ: AtomicU64 = AtomicU64::new(0);
static WARNED_NO_PROCESS_LOCK: AtomicBool = AtomicBool::new(false);

pub const CHANGED_MEANWHILE: &str =
    "the file was changed by another app while it was being saved; nothing was written, try again";

const TEMP_EXT: &str = "lpview-tmp";
const BACKUP_EXT: &str = "lpview-bak";
const MAX_LINKS: usize = 40;
const LOCK_BUCKETS: u64 = 256;
const RENAME_TRIES: u32 = 5;

#[derive(Debug)]
pub struct PathLock {
    keys: Vec<PathBuf>,
    across: Vec<std::fs::File>,
}

fn key_of(path: &Path) -> PathBuf {
    let real = resolve_links(path).unwrap_or_else(|_| path.to_path_buf());
    match (real.parent(), real.file_name()) {
        (Some(dir), Some(name)) => std::fs::canonicalize(dir)
            .map(|d| d.join(name))
            .unwrap_or(real),
        _ => real,
    }
}

fn bucket_of(key: &Path) -> u64 {
    let text = key.to_string_lossy();
    let folded = if cfg!(any(windows, target_os = "macos")) {
        text.to_lowercase()
    } else {
        text.into_owned()
    };
    let hash = folded.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    });
    hash % LOCK_BUCKETS
}

fn lock_dir() -> Option<&'static Path> {
    static DIR: OnceLock<Option<PathBuf>> = OnceLock::new();
    DIR.get_or_init(|| {
        let dir = if cfg!(test) {
            Some(std::env::temp_dir().join("lpview-test-write-locks"))
        } else {
            crate::appdirs::data_dir().map(|d| d.join("write-locks"))
        }?;
        std::fs::create_dir_all(&dir).ok()?;
        Some(dir)
    })
    .as_deref()
}

fn warn_no_process_lock(why: &str) {
    if !WARNED_NO_PROCESS_LOCK.swap(true, Ordering::Relaxed) {
        eprintln!("writes into files are not locked against other copies of the app: {why}");
    }
}

fn lock_across_processes(keys: &[PathBuf]) -> Vec<std::fs::File> {
    let Some(dir) = lock_dir() else {
        warn_no_process_lock("the lock folder in the app data folder cannot be created");
        return Vec::new();
    };
    let mut buckets: Vec<u64> = keys.iter().map(|k| bucket_of(k)).collect();
    buckets.sort_unstable();
    buckets.dedup();
    buckets
        .into_iter()
        .filter_map(|b| {
            let file = std::fs::OpenOptions::new()
                .create(true)
                .truncate(false)
                .read(true)
                .write(true)
                .open(dir.join(format!("{b:02x}.lock")))
                .and_then(|f| f.lock().map(|()| f))
                .map_err(|e| warn_no_process_lock(&e.to_string()))
                .ok()?;
            Some(file)
        })
        .collect()
}

pub fn lock(path: &Path) -> PathLock {
    lock_all(&[path])
}

pub fn lock_all(paths: &[&Path]) -> PathLock {
    let lock = take(paths);
    let _ = tidy(&lock.keys, false);
    lock
}

pub fn lock_for_write(path: &Path) -> Result<PathLock, String> {
    lock_all_for_write(&[path])
}

pub fn lock_all_for_write(paths: &[&Path]) -> Result<PathLock, String> {
    let lock = take(paths);
    tidy(&lock.keys, true)?;
    Ok(lock)
}

fn take(paths: &[&Path]) -> PathLock {
    let mut keys: Vec<PathBuf> = paths.iter().map(|p| key_of(p)).collect();
    keys.sort();
    keys.dedup();
    let mut held = HELD.lock().unwrap_or_else(|e| e.into_inner());
    while keys.iter().any(|k| held.contains(k)) {
        held = FREED.wait(held).unwrap_or_else(|e| e.into_inner());
    }
    held.extend(keys.iter().cloned());
    drop(held);
    let across = lock_across_processes(&keys);
    PathLock { keys, across }
}

impl Drop for PathLock {
    fn drop(&mut self) {
        for file in self.across.drain(..) {
            let _ = file.unlock();
        }
        let mut held = HELD.lock().unwrap_or_else(|e| e.into_inner());
        held.retain(|k| !self.keys.contains(k));
        FREED.notify_all();
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Stamp {
    len: u64,
    modified: Option<SystemTime>,
}

pub const MTIME_STEP: Duration = Duration::from_secs(2);

fn millis(t: SystemTime) -> u128 {
    t.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis())
}

pub fn move_mtime_past(path: &Path, before: Stamp) -> Result<(), String> {
    let Some(old) = before.modified else {
        return Ok(());
    };
    let now = std::fs::metadata(path)
        .and_then(|m| m.modified())
        .map_err(|e| e.to_string())?;
    if millis(now) > millis(old) {
        return Ok(());
    }
    std::fs::OpenOptions::new()
        .read(cfg!(unix))
        .write(!cfg!(unix))
        .open(path)
        .and_then(|f| f.set_modified(SystemTime::now().max(old + MTIME_STEP)))
        .map_err(|e| e.to_string())
}

pub fn stamp(path: &Path) -> Result<Stamp, String> {
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    Ok(Stamp {
        len: meta.len(),
        modified: meta.modified().ok(),
    })
}

fn side_names(path: &Path) -> (PathBuf, PathBuf) {
    let tag = format!(
        ".{}-{}.",
        std::process::id(),
        TEMP_SEQ.fetch_add(1, Ordering::Relaxed)
    );
    let with = |ext: &str| {
        let mut side = path.as_os_str().to_owned();
        side.push(format!("{tag}{ext}"));
        PathBuf::from(side)
    };
    (with(TEMP_EXT), with(BACKUP_EXT))
}

fn resolve_links(path: &Path) -> Result<PathBuf, String> {
    let mut at = path.to_path_buf();
    for _ in 0..MAX_LINKS {
        let is_link = std::fs::symlink_metadata(&at).is_ok_and(|m| m.file_type().is_symlink());
        if !is_link {
            return Ok(at);
        }
        let target = std::fs::read_link(&at).map_err(|e| e.to_string())?;
        at = match at.parent() {
            Some(dir) if target.is_relative() => dir.join(target),
            _ => target,
        };
    }
    Err(format!(
        "{} is a chain of more than {MAX_LINKS} links",
        path.display()
    ))
}

#[cfg(target_os = "macos")]
fn carry_xattrs_and_acl(from: &std::fs::File, to: &std::fs::File) {
    use std::ffi::{c_int, c_void};
    use std::os::fd::AsRawFd;
    const COPYFILE_ACL: u32 = 1;
    const COPYFILE_XATTR: u32 = 1 << 2;
    unsafe extern "C" {
        fn fcopyfile(from: c_int, to: c_int, state: *mut c_void, flags: u32) -> c_int;
    }
    for flags in [COPYFILE_XATTR, COPYFILE_ACL] {
        unsafe {
            fcopyfile(
                from.as_raw_fd(),
                to.as_raw_fd(),
                std::ptr::null_mut(),
                flags,
            );
        }
    }
}

#[cfg(target_os = "macos")]
fn clear_acl(path: &Path) {
    use std::ffi::{CString, c_char, c_int, c_void};
    use std::os::unix::ffi::OsStrExt;
    const ACL_TYPE_EXTENDED: c_int = 0x100;
    unsafe extern "C" {
        fn acl_init(count: c_int) -> *mut c_void;
        fn acl_set_file(path: *const c_char, kind: c_int, acl: *mut c_void) -> c_int;
        fn acl_free(obj: *mut c_void) -> c_int;
    }
    let Ok(c) = CString::new(path.as_os_str().as_bytes()) else {
        return;
    };
    unsafe {
        let empty = acl_init(0);
        if empty.is_null() {
            return;
        }
        acl_set_file(c.as_ptr(), ACL_TYPE_EXTENDED, empty);
        acl_free(empty);
    }
}

#[cfg(not(target_os = "macos"))]
fn clear_acl(_path: &Path) {}

fn remove_temp(tmp: &Path) {
    if std::fs::symlink_metadata(tmp).is_err() {
        return;
    }
    clear_acl(tmp);
    let _ = std::fs::remove_file(tmp);
}

#[cfg(unix)]
fn carry_owner(meta: &std::fs::Metadata, to: &std::fs::File) {
    use std::os::unix::fs::{MetadataExt, fchown};
    if fchown(to, Some(meta.uid()), Some(meta.gid())).is_err() {
        let _ = fchown(to, None, Some(meta.gid()));
    }
}

#[cfg(unix)]
fn carry_attributes(from: &Path, to: &std::fs::File) {
    let Ok(source) = std::fs::File::open(from) else {
        return;
    };
    #[cfg(target_os = "macos")]
    carry_xattrs_and_acl(&source, to);
    if let Ok(meta) = source.metadata() {
        carry_owner(&meta, to);
        let _ = to.set_permissions(meta.permissions());
    }
}

#[cfg(not(unix))]
fn carry_attributes(_from: &Path, _to: &std::fs::File) {}

fn write_synced(tmp: &Path, data: &[u8], like: &Path) -> std::io::Result<()> {
    let mut f = std::fs::File::create(tmp)?;
    carry_attributes(like, &f);
    f.write_all(data)?;
    f.sync_all()
}

#[cfg(unix)]
fn sync_dir(path: &Path) {
    if let Some(dir) = path.parent()
        && let Ok(d) = std::fs::File::open(dir)
    {
        let _ = d.sync_all();
    }
}

#[cfg(not(unix))]
fn sync_dir(_path: &Path) {}

fn side_tag(file_name: &str, of: &str, ext: &str) -> Option<(u64, u64)> {
    let rest = file_name
        .strip_prefix(of)?
        .strip_suffix(ext)?
        .strip_suffix('.')?;
    let (pid, seq) = rest.strip_prefix('.')?.split_once('-')?;
    let number = |s: &str| {
        s.bytes()
            .all(|b| b.is_ascii_digit())
            .then(|| s.parse::<u64>().ok())
            .flatten()
    };
    Some((number(pid)?, number(seq)?))
}

fn is_stale_temp(file_name: &str, of: &str) -> bool {
    let legacy = file_name.strip_prefix(of).and_then(|r| r.strip_prefix('.')) == Some(TEMP_EXT);
    legacy
        || side_tag(file_name, of, TEMP_EXT)
            .is_some_and(|(pid, _)| pid != u64::from(std::process::id()))
}

fn there(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok()
}

pub(crate) fn retrying(
    run: impl Fn() -> std::io::Result<()>,
    may_pass: impl Fn(&std::io::Error) -> bool,
) -> std::io::Result<()> {
    let mut wait = Duration::from_millis(50);
    for _ in 1..RENAME_TRIES {
        match run() {
            Err(e) if may_pass(&e) => {}
            done => return done,
        }
        std::thread::sleep(wait);
        wait *= 2;
    }
    run()
}

pub(crate) fn rename_retrying(from: &Path, to: &Path) -> std::io::Result<()> {
    retrying(|| std::fs::rename(from, to), |_| true)
}

struct Side {
    name: String,
    entry: std::fs::DirEntry,
}

fn sides_in(dir: &Path) -> Vec<Side> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            (name.ends_with(TEMP_EXT) || name.ends_with(BACKUP_EXT)).then_some(Side { name, entry })
        })
        .collect()
}

fn tidy(keys: &[PathBuf], restore: bool) -> Result<(), String> {
    let mut by_dir: std::collections::BTreeMap<&Path, Vec<&Path>> = Default::default();
    for key in keys {
        if let Some(dir) = key.parent() {
            by_dir.entry(dir).or_default().push(key);
        }
    }
    for (dir, keys) in by_dir {
        let sides = sides_in(dir);
        for key in keys {
            let Some(name) = key.file_name().map(|n| n.to_string_lossy()) else {
                continue;
            };
            if restore {
                put_back(key, &name, &sides)?;
            }
            if there(key) {
                clear_sides(&name, &sides);
            }
        }
    }
    Ok(())
}

fn put_back(key: &Path, name: &str, sides: &[Side]) -> Result<(), String> {
    if there(key) {
        return Ok(());
    }
    let paired = |tag| {
        sides
            .iter()
            .find(|s| side_tag(&s.name, name, TEMP_EXT) == Some(tag))
    };
    let newest = sides
        .iter()
        .filter_map(|s| {
            let (pid, seq) = side_tag(&s.name, name, BACKUP_EXT)?;
            let tmp = paired((pid, seq))?;
            let modified = s.entry.metadata().ok()?.modified().ok()?;
            Some(((modified, seq, pid), s, tmp))
        })
        .max_by_key(|(order, _, _)| *order);
    let Some((_, bak, tmp)) = newest else {
        return Ok(());
    };
    let bak = bak.entry.path();
    rename_retrying(&bak, key).map_err(|e| {
        format!(
            "a save into {} was cut off and left it as {}; putting it back failed, so nothing was saved: {e}",
            key.display(),
            bak.display()
        )
    })?;
    remove_temp(&tmp.entry.path());
    Ok(())
}

const STALE_TEMP_AGE: std::time::Duration = std::time::Duration::from_secs(600);

fn old_enough(entry: &std::fs::DirEntry) -> bool {
    entry
        .metadata()
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.elapsed().ok())
        .is_some_and(|age| age >= STALE_TEMP_AGE)
}

fn clear_sides(name: &str, sides: &[Side]) {
    for side in sides {
        let backup = side_tag(&side.name, name, BACKUP_EXT).is_some();
        if backup || (is_stale_temp(&side.name, name) && old_enough(&side.entry)) {
            remove_temp(&side.entry.path());
        }
    }
}

pub fn is_moved_aside(from: &Path, to: &Path) -> bool {
    let (Some(f), Some(t)) = (from.file_name(), to.file_name()) else {
        return false;
    };
    from.parent() == to.parent()
        && side_tag(&t.to_string_lossy(), &f.to_string_lossy(), BACKUP_EXT).is_some()
}

pub fn restore_orphans(renames: &[(PathBuf, PathBuf)]) -> Vec<PathBuf> {
    renames
        .iter()
        .filter(|(from, to)| is_moved_aside(from, to) && !there(from))
        .filter_map(|(from, _)| {
            drop(lock_for_write(from).ok()?);
            there(from).then(|| from.clone())
        })
        .collect()
}

#[cfg(any(windows, test))]
fn settle_failed_replace(path: &Path, tmp: &Path, bak: &Path, why: String) -> Result<(), String> {
    match (there(path), there(tmp), there(bak)) {
        (true, true, false) => std::fs::rename(tmp, path).map_err(|_| {
            remove_temp(tmp);
            why
        }),
        (true, true, true) => {
            remove_temp(tmp);
            remove_temp(bak);
            Err(why)
        }
        (true, false, _) => {
            remove_temp(bak);
            Ok(())
        }
        (false, _, true) => {
            let later = if there(tmp) {
                " until the next save puts it back"
            } else {
                ""
            };
            rename_retrying(bak, path)
                .map_err(|e| format!("{why}; the file is kept as {}{later}: {e}", bak.display()))?;
            remove_temp(tmp);
            Err(why)
        }
        (false, true, false) => rename_retrying(tmp, path)
            .map_err(|e| format!("{why}; the new file is kept as {}: {e}", tmp.display())),
        (false, false, false) => Err(why),
    }
}

#[cfg(windows)]
fn swap_in(tmp: &Path, bak: &Path, path: &Path) -> Result<(), String> {
    use windows::Win32::Storage::FileSystem::{
        REPLACEFILE_IGNORE_ACL_ERRORS, REPLACEFILE_IGNORE_MERGE_ERRORS, ReplaceFileW,
    };
    use windows::core::HSTRING;
    if std::fs::symlink_metadata(path).is_err() {
        return std::fs::rename(tmp, path).map_err(|e| {
            remove_temp(tmp);
            e.to_string()
        });
    }
    let replaced = unsafe {
        ReplaceFileW(
            &HSTRING::from(path.as_os_str()),
            &HSTRING::from(tmp.as_os_str()),
            &HSTRING::from(bak.as_os_str()),
            REPLACEFILE_IGNORE_MERGE_ERRORS | REPLACEFILE_IGNORE_ACL_ERRORS,
            None,
            None,
        )
    };
    match replaced {
        Ok(()) => {
            remove_temp(bak);
            Ok(())
        }
        Err(e) => settle_failed_replace(path, tmp, bak, e.message()),
    }
}

#[cfg(not(windows))]
fn swap_in(tmp: &Path, _bak: &Path, path: &Path) -> Result<(), String> {
    std::fs::rename(tmp, path).map_err(|e| {
        remove_temp(tmp);
        e.to_string()
    })
}

pub fn replace_file(path: &Path, data: &[u8], read: Option<Stamp>) -> Result<(), String> {
    let path = &resolve_links(path)?;
    let (tmp, bak) = side_names(path);
    if let Err(e) = write_synced(&tmp, data, path) {
        remove_temp(&tmp);
        return Err(e.to_string());
    }
    if let Some(read) = read
        && stamp(path).ok() != Some(read)
    {
        remove_temp(&tmp);
        return Err(CHANGED_MEANWHILE.into());
    }
    swap_in(&tmp, &bak, path)?;
    sync_dir(path);
    if let Some(read) = read {
        let _ = move_mtime_past(path, read);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lpview-filelock-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn is_locked(path: &Path) -> bool {
        let key = key_of(path);
        HELD.lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains(&key)
    }

    #[test]
    fn temp_files_another_run_left_behind_are_swept_by_the_next_lock() {
        let dir = temp_dir("sweep");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"old").unwrap();
        let hour_ago = SystemTime::now() - std::time::Duration::from_secs(3600);
        let old = |name: &str| {
            let f = std::fs::File::create(dir.join(name)).unwrap();
            f.set_modified(hour_ago).unwrap();
        };
        let mine = format!("a.jpg.{}-99.lpview-tmp", std::process::id());
        for name in [
            "a.jpg.lpview-tmp",
            "a.jpg.1-0.lpview-tmp",
            mine.as_str(),
            "b.jpg.1-0.lpview-tmp",
            "a.jpg.x.jpg.1-0.lpview-tmp",
        ] {
            old(name);
        }
        std::fs::write(dir.join("a.jpg.2-0.lpview-tmp"), b"fresh").unwrap();
        drop(lock(&photo));
        let mut left: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .collect();
        left.sort();
        let mut want = vec![
            "a.jpg".to_string(),
            "a.jpg.2-0.lpview-tmp".to_string(),
            mine,
            "a.jpg.x.jpg.1-0.lpview-tmp".to_string(),
            "b.jpg.1-0.lpview-tmp".to_string(),
        ];
        want.sort();
        assert_eq!(left, want);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_second_writer_of_a_path_waits_for_the_first() {
        let dir = temp_dir("wait");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"x").unwrap();
        let other = dir.join("b.jpg");
        std::fs::write(&other, b"x").unwrap();
        let first = lock(&photo);
        drop(lock(&other));
        let (tx, rx) = mpsc::channel();
        let p = photo.clone();
        let waiter = std::thread::spawn(move || {
            let held = lock(&p);
            tx.send(()).unwrap();
            drop(held);
        });
        assert!(rx.try_recv().is_err());
        assert!(is_locked(&photo));
        drop(first);
        rx.recv().unwrap();
        waiter.join().unwrap();
        assert!(!is_locked(&photo));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn every_write_has_its_own_temp_file_and_leaves_none_behind() {
        let dir = temp_dir("temp");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"old").unwrap();
        assert_ne!(side_names(&photo), side_names(&photo));
        replace_file(&photo, b"new", Some(stamp(&photo).unwrap())).unwrap();
        assert_eq!(std::fs::read(&photo).unwrap(), b"new");
        let left: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name())
            .collect();
        assert_eq!(left, ["a.jpg"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_file_changed_after_it_was_read_is_not_overwritten() {
        let dir = temp_dir("changed");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"as read").unwrap();
        let read = stamp(&photo).unwrap();
        std::fs::write(&photo, b"another app's edit").unwrap();
        assert_eq!(
            replace_file(&photo, b"ours", Some(read)),
            Err(CHANGED_MEANWHILE.to_string())
        );
        assert_eq!(std::fs::read(&photo).unwrap(), b"another app's edit");
        let left = std::fs::read_dir(&dir).unwrap().count();
        assert_eq!(left, 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn stays_on(path: &Path, t: SystemTime) {
        std::fs::OpenOptions::new()
            .write(true)
            .open(path)
            .unwrap()
            .set_modified(t)
            .unwrap();
    }

    #[test]
    fn a_write_inside_one_mtime_granule_still_gets_a_newer_mtime() {
        let dir = temp_dir("granule");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"old").unwrap();
        let ahead = SystemTime::now() + Duration::from_secs(3600);
        let granule = UNIX_EPOCH
            + Duration::from_secs(ahead.duration_since(UNIX_EPOCH).unwrap().as_secs() / 2 * 2);
        stays_on(&photo, granule);
        let read = stamp(&photo).unwrap();
        std::fs::write(&photo, b"new").unwrap();
        stays_on(&photo, granule);
        move_mtime_past(&photo, read).unwrap();
        let now = std::fs::metadata(&photo).unwrap().modified().unwrap();
        assert_eq!(now, granule + MTIME_STEP);

        let read = stamp(&photo).unwrap();
        std::fs::write(&photo, b"newer").unwrap();
        stays_on(&photo, granule + MTIME_STEP + Duration::from_millis(400));
        move_mtime_past(&photo, read).unwrap();
        let later = std::fs::metadata(&photo).unwrap().modified().unwrap();
        assert_eq!(later, granule + MTIME_STEP + Duration::from_millis(400));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_bump_never_lags_behind_the_clock() {
        let dir = temp_dir("clock");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"old").unwrap();
        let long_ago = UNIX_EPOCH + Duration::from_secs(1_700_000_000);
        stays_on(&photo, long_ago);
        let read = stamp(&photo).unwrap();
        let started = SystemTime::now();
        std::fs::write(&photo, b"new").unwrap();
        stays_on(&photo, long_ago);
        move_mtime_past(&photo, read).unwrap();
        let now = std::fs::metadata(&photo).unwrap().modified().unwrap();
        assert!(millis(now) >= millis(started));
        assert!(now < SystemTime::now() + MTIME_STEP);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_replace_never_keeps_the_mtime_it_read() {
        let dir = temp_dir("replace-mtime");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"old").unwrap();
        let ahead = SystemTime::now() + Duration::from_secs(3600);
        stays_on(&photo, ahead);
        replace_file(&photo, b"new", Some(stamp(&photo).unwrap())).unwrap();
        let now = std::fs::metadata(&photo).unwrap().modified().unwrap();
        assert!(millis(now) > millis(ahead));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_first_write_has_nothing_to_carry_over() {
        let dir = temp_dir("first");
        let sidecar = dir.join("a.jpg.xmp");
        replace_file(&sidecar, b"new", None).unwrap();
        assert_eq!(std::fs::read(&sidecar).unwrap(), b"new");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn names_in(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    fn make_link(target: &Path, link: &Path) -> bool {
        #[cfg(unix)]
        let made = std::os::unix::fs::symlink(target, link);
        #[cfg(windows)]
        let made = std::os::windows::fs::symlink_file(target, link);
        made.is_ok()
    }

    #[test]
    fn a_write_through_a_link_edits_the_target_and_keeps_the_link() {
        let dir = temp_dir("link");
        let photo = dir.join("real.jpg");
        std::fs::write(&photo, b"old").unwrap();
        let link = dir.join("link.jpg");
        let chain = dir.join("chain.jpg");
        if !make_link(Path::new("real.jpg"), &link) || !make_link(&link, &chain) {
            assert!(
                std::env::var_os("CI").is_none(),
                "CI must be able to create symlinks"
            );
            eprintln!("skipped: this account cannot create symlinks");
            return;
        }
        replace_file(&chain, b"new", Some(stamp(&chain).unwrap())).unwrap();
        for l in [&link, &chain] {
            assert!(
                std::fs::symlink_metadata(l)
                    .unwrap()
                    .file_type()
                    .is_symlink()
            );
        }
        assert_eq!(std::fs::read(&photo).unwrap(), b"new");
        assert_eq!(names_in(&dir), ["chain.jpg", "link.jpg", "real.jpg"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_loop_of_links_is_refused_and_left_alone() {
        let dir = temp_dir("link-loop");
        let a = dir.join("a.jpg");
        let b = dir.join("b.jpg");
        if !make_link(&b, &a) || !make_link(&a, &b) {
            assert!(
                std::env::var_os("CI").is_none(),
                "CI must be able to create symlinks"
            );
            eprintln!("skipped: this account cannot create symlinks");
            return;
        }
        assert!(replace_file(&a, b"new", None).is_err());
        assert_eq!(names_in(&dir), ["a.jpg", "b.jpg"]);
        for l in [&a, &b] {
            assert!(
                std::fs::symlink_metadata(l)
                    .unwrap()
                    .file_type()
                    .is_symlink()
            );
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn age(path: &Path, by: Duration) {
        std::fs::OpenOptions::new()
            .write(true)
            .open(path)
            .unwrap()
            .set_modified(SystemTime::now() - by)
            .unwrap();
    }

    fn write_pair(dir: &Path, tag: &str, content: &str, by: Duration) {
        for ext in [BACKUP_EXT, TEMP_EXT] {
            let side = dir.join(format!("a.jpg.{tag}.{ext}"));
            std::fs::write(&side, content).unwrap();
            age(&side, by);
        }
    }

    #[test]
    fn side_files_go_only_while_their_file_exists_and_backups_at_any_age() {
        let dir = temp_dir("sweep-backup");
        for name in [
            "a.jpg.1-0.lpview-bak",
            "a.jpg.1-1.lpview-tmp",
            "b.xmp.1-0.lpview-tmp",
        ] {
            std::fs::write(dir.join(name), b"x").unwrap();
            age(&dir.join(name), Duration::from_secs(3600));
        }
        std::fs::write(dir.join("a.jpg.1-5.lpview-bak"), b"x").unwrap();
        std::fs::write(
            dir.join(format!("a.jpg.{}-5.lpview-bak", std::process::id())),
            b"x",
        )
        .unwrap();
        std::fs::write(dir.join("a.jpg"), b"old").unwrap();
        drop(lock_all(&[&dir.join("a.jpg"), &dir.join("b.xmp")]));
        assert_eq!(names_in(&dir), ["a.jpg", "b.xmp.1-0.lpview-tmp"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn locking_for_a_write_puts_back_a_file_a_crash_left_under_its_backup_name() {
        let dir = temp_dir("restore");
        let photo = dir.join("a.jpg");
        write_pair(&dir, "1-0", "older", Duration::from_secs(7200));
        let own = format!("{}-7", std::process::id());
        write_pair(&dir, &own, "rating 5, keywords", Duration::from_secs(3600));
        std::fs::write(dir.join("a.jpg.1-9.lpview-bak"), b"left over").unwrap();
        drop(lock(&photo));
        assert!(!photo.exists());
        drop(lock_for_write(&photo).unwrap());
        assert_eq!(std::fs::read(&photo).unwrap(), b"rating 5, keywords");
        assert_eq!(names_in(&dir), ["a.jpg"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_deleted_file_with_a_leftover_backup_stays_deleted() {
        let dir = temp_dir("deleted");
        let photo = dir.join("a.jpg");
        let left = dir.join("a.jpg.1-0.lpview-bak");
        std::fs::write(&left, b"old").unwrap();
        drop(lock_for_write(&photo).unwrap());
        assert!(!photo.exists());
        assert_eq!(names_in(&dir), ["a.jpg.1-0.lpview-bak"]);
        std::fs::write(&photo, b"new").unwrap();
        drop(lock(&photo));
        std::fs::remove_file(&photo).unwrap();
        drop(lock_for_write(&photo).unwrap());
        assert!(names_in(&dir).is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn on_equal_times_the_backup_with_the_higher_number_wins() {
        let dir = temp_dir("restore-tie");
        let photo = dir.join("a.jpg");
        write_pair(&dir, "1-9", "nine", Duration::from_secs(60));
        write_pair(&dir, "1-10", "ten", Duration::ZERO);
        let same = std::fs::metadata(dir.join("a.jpg.1-9.lpview-bak"))
            .unwrap()
            .modified()
            .unwrap();
        std::fs::OpenOptions::new()
            .write(true)
            .open(dir.join("a.jpg.1-10.lpview-bak"))
            .unwrap()
            .set_modified(same)
            .unwrap();
        drop(lock_for_write(&photo).unwrap());
        assert_eq!(std::fs::read(&photo).unwrap(), b"ten");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    fn block_renames(dir: &Path) -> std::fs::File {
        use std::os::windows::fs::OpenOptionsExt;
        std::fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(dir.join("a.jpg.1-0.lpview-bak"))
            .unwrap()
    }

    #[cfg(unix)]
    fn block_renames(dir: &Path) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o555)).unwrap();
        dir.to_path_buf()
    }

    #[cfg(unix)]
    fn allow_renames(dir: PathBuf) {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    #[cfg(windows)]
    fn allow_renames(open: std::fs::File) {
        drop(open);
    }

    #[test]
    fn a_failed_put_back_stops_the_write_and_names_the_backup() {
        let dir = temp_dir("restore-fails");
        let photo = dir.join("a.jpg");
        write_pair(&dir, "1-0", "the photo", Duration::from_secs(60));
        let blocked = block_renames(&dir);
        let got = lock_for_write(&photo).map(drop);
        allow_renames(blocked);
        let why = got.unwrap_err();
        assert!(why.contains("a.jpg.1-0.lpview-bak"), "{why}");
        assert!(!photo.exists());
        drop(lock_for_write(&photo).unwrap());
        assert_eq!(std::fs::read(&photo).unwrap(), b"the photo");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_a_file_moved_to_its_backup_name_is_put_back() {
        let dir = temp_dir("restore-many");
        let (a, b, d) = (dir.join("a.jpg"), dir.join("b.jpg"), dir.join("d.jpg"));
        write_pair(&dir, "1-0", "a", Duration::ZERO);
        for name in ["b.jpg.1-0.lpview-bak", "b.jpg.1-0.lpview-tmp", "d.jpg"] {
            std::fs::write(dir.join(name), b"b").unwrap();
        }
        let renames = [
            (a.clone(), dir.join("a.jpg.1-0.lpview-bak")),
            (b, d),
            (dir.join("c.jpg"), dir.join("c.jpg.1-0.lpview-bak")),
        ];
        assert_eq!(restore_orphans(&renames), [a]);
        assert_eq!(
            names_in(&dir),
            [
                "a.jpg",
                "b.jpg.1-0.lpview-bak",
                "b.jpg.1-0.lpview-tmp",
                "d.jpg"
            ]
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn settle_case(tag: &str, photo: &str, tmp: &str, bak: &str) -> (PathBuf, Result<(), String>) {
        let dir = temp_dir(tag);
        let path = dir.join("a.jpg");
        let (t, b) = (
            dir.join("a.jpg.1-0.lpview-tmp"),
            dir.join("a.jpg.1-1.lpview-bak"),
        );
        for (p, content) in [(&path, photo), (&t, tmp), (&b, bak)] {
            if !content.is_empty() {
                std::fs::write(p, content).unwrap();
            }
        }
        let got = settle_failed_replace(&path, &t, &b, "failed".into());
        (dir, got)
    }

    #[test]
    fn a_replace_that_failed_halfway_settles_from_what_is_on_disk() {
        let cases = [
            ("settle-moved-aside", "", "new", "old", false, "old"),
            ("settle-old-gone", "", "new", "", true, "new"),
            ("settle-swapped", "new", "", "old", true, "new"),
            ("settle-untouched", "old", "new", "", true, "new"),
            ("settle-copied", "old", "new", "old", false, "old"),
            ("settle-temp-gone", "", "", "old", false, "old"),
            ("settle-done", "new", "", "", true, "new"),
            ("settle-nothing", "", "", "", false, ""),
        ];
        for (tag, photo, tmp, bak, ok, want) in cases {
            let (dir, got) = settle_case(tag, photo, tmp, bak);
            assert_eq!(got.is_ok(), ok, "{tag}: {got:?}");
            let left = std::fs::read_to_string(dir.join("a.jpg")).unwrap_or_default();
            assert_eq!(left, want, "{tag}");
            let names: &[&str] = if want.is_empty() { &[] } else { &["a.jpg"] };
            assert_eq!(names_in(&dir), names, "{tag}");
            std::fs::remove_dir_all(&dir).unwrap();
        }
    }

    const CHILD_DIR: &str = "LPVIEW_FILELOCK_CHILD_DIR";
    const ROUNDS: u32 = 40;

    fn count_up(counter: &Path) {
        for _ in 0..ROUNDS {
            let _held = lock(counter);
            let read = stamp(counter).unwrap();
            let n: u32 = std::fs::read_to_string(counter).unwrap().parse().unwrap();
            std::thread::sleep(Duration::from_millis(2));
            replace_file(counter, (n + 1).to_string().as_bytes(), Some(read)).unwrap();
        }
    }

    #[test]
    fn second_instance_counting_up() {
        if let Some(dir) = std::env::var_os(CHILD_DIR) {
            count_up(&PathBuf::from(dir).join("count.txt"));
        }
    }

    #[test]
    fn two_instances_saving_into_one_file_never_overlap() {
        let dir = temp_dir("across");
        let counter = dir.join("count.txt");
        std::fs::write(&counter, b"0").unwrap();
        let child = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "filelock::tests::second_instance_counting_up"])
            .env(CHILD_DIR, &dir)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .unwrap();
        count_up(&counter);
        let out = child.wait_with_output().unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stdout)
        );
        assert_eq!(
            std::fs::read_to_string(&counter).unwrap(),
            (2 * ROUNDS).to_string()
        );
        assert_eq!(names_in(&dir), ["count.txt"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn keys_in_one_bucket_still_lock_one_after_the_other() {
        let dir = temp_dir("bucket");
        let first = dir.join("a.jpg");
        std::fs::write(&first, b"x").unwrap();
        let bucket = bucket_of(&key_of(&first));
        let twin = (0..100_000)
            .map(|i| dir.join(format!("{i}.jpg")))
            .find(|p| p != &first && bucket_of(&key_of(p)) == bucket)
            .unwrap();
        assert_eq!(lock_all(&[&first, &twin]).across.len(), 1);
        let held = lock(&first);
        let (tx, rx) = mpsc::channel();
        let waiter = std::thread::spawn(move || {
            let again = lock(&twin);
            tx.send(()).unwrap();
            drop(again);
        });
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err());
        drop(held);
        rx.recv().unwrap();
        waiter.join().unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_rewrite_keeps_the_group() {
        use std::os::unix::fs::{MetadataExt, chown};
        let dir = temp_dir("group");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"old").unwrap();
        let mine = std::fs::metadata(&photo).unwrap().gid();
        let out = std::process::Command::new("id").arg("-G").output().unwrap();
        let groups = String::from_utf8_lossy(&out.stdout).into_owned();
        let other = groups
            .split_whitespace()
            .filter_map(|g| g.parse::<u32>().ok())
            .filter(|g| *g != mine)
            .find(|g| chown(&photo, None, Some(*g)).is_ok());
        let Some(other) = other else {
            eprintln!("skipped: the user is in one group only");
            return;
        };
        for read in [true, false] {
            let read = read.then(|| stamp(&photo).unwrap());
            replace_file(&photo, b"new", read).unwrap();
            assert_eq!(std::fs::metadata(&photo).unwrap().gid(), other);
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    fn explicit_read_for_everyone(path: &Path) -> bool {
        let out = std::process::Command::new("icacls")
            .arg(path)
            .output()
            .unwrap();
        String::from_utf8_lossy(&out.stdout)
            .lines()
            .any(|l| l.contains(":(R)") && !l.contains("(I)"))
    }

    #[cfg(windows)]
    #[test]
    fn a_rewrite_on_windows_keeps_streams_its_own_access_rules_and_creation_time() {
        use std::os::windows::fs::FileTimesExt;
        let dir = temp_dir("replacefile");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"old").unwrap();
        let stream = PathBuf::from(format!("{}:lpview.note", photo.display()));
        std::fs::write(&stream, b"kept").unwrap();
        let born = UNIX_EPOCH + Duration::from_secs(1_600_000_000);
        std::fs::OpenOptions::new()
            .write(true)
            .open(&photo)
            .unwrap()
            .set_times(std::fs::FileTimes::new().set_created(born))
            .unwrap();
        let granted = std::process::Command::new("icacls")
            .arg(&photo)
            .args(["/grant", "*S-1-1-0:(R)"])
            .output()
            .unwrap();
        assert!(granted.status.success(), "{granted:?}");
        assert!(explicit_read_for_everyone(&photo));
        replace_file(&photo, b"new", Some(stamp(&photo).unwrap())).unwrap();
        assert_eq!(std::fs::read(&photo).unwrap(), b"new");
        assert_eq!(std::fs::read(&stream).unwrap(), b"kept");
        assert_eq!(std::fs::metadata(&photo).unwrap().created().unwrap(), born);
        assert!(explicit_read_for_everyone(&photo));
        assert_eq!(names_in(&dir), ["a.jpg"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn a_photo_another_app_holds_open_is_left_as_it_was() {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;
        let dir = temp_dir("held-open");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, b"old").unwrap();
        let other_app = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(&photo)
            .unwrap();
        assert!(replace_file(&photo, b"new", Some(stamp(&photo).unwrap())).is_err());
        drop(other_app);
        assert_eq!(std::fs::read(&photo).unwrap(), b"old");
        assert_eq!(names_in(&dir), ["a.jpg"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_failed_save_removes_its_temp_file_under_a_deny_delete_rule() {
        let run = |args: &[&str]| {
            let out = std::process::Command::new("/bin/chmod")
                .args(args)
                .output()
                .unwrap();
            assert!(out.status.success(), "{args:?}: {out:?}");
        };
        let dir = temp_dir("deny-delete");
        let photo = dir.join("a.jpg");
        let path = photo.to_string_lossy().into_owned();
        std::fs::write(&photo, b"as read").unwrap();
        run(&["+a", "everyone deny delete", &path]);
        let read = stamp(&photo).unwrap();
        std::fs::OpenOptions::new()
            .append(true)
            .open(&photo)
            .unwrap()
            .write_all(b", then edited")
            .unwrap();
        assert_eq!(
            replace_file(&photo, b"ours", Some(read)),
            Err(CHANGED_MEANWHILE.to_string())
        );
        assert_eq!(names_in(&dir), ["a.jpg"]);
        run(&["-N", &path]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_rewrite_keeps_the_permissions_and_gets_a_new_mtime() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("mode");
        for mode in [0o600, 0o640, 0o444] {
            let photo = dir.join(format!("{mode:o}.jpg"));
            std::fs::write(&photo, b"old").unwrap();
            let ahead = SystemTime::now() + Duration::from_secs(3600);
            stays_on(&photo, ahead);
            std::fs::set_permissions(&photo, std::fs::Permissions::from_mode(mode)).unwrap();
            replace_file(&photo, b"new", Some(stamp(&photo).unwrap())).unwrap();
            let meta = std::fs::metadata(&photo).unwrap();
            assert_eq!(std::fs::read(&photo).unwrap(), b"new");
            assert_eq!(meta.permissions().mode() & 0o777, mode);
            assert!(millis(meta.modified().unwrap()) > millis(ahead), "{mode:o}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn a_rewrite_keeps_finder_tags_and_acls_but_not_the_old_mtime() {
        let run = |program: &str, args: &[&str]| {
            let out = std::process::Command::new(program)
                .args(args)
                .output()
                .unwrap();
            assert!(out.status.success(), "{program} {args:?}: {out:?}");
            String::from_utf8_lossy(&out.stdout).into_owned()
        };
        const TAGS: &str = "com.apple.metadata:_kMDItemUserTags";
        let dir = temp_dir("xattr");
        let photo = dir.join("a.jpg");
        let path = photo.to_string_lossy().into_owned();
        std::fs::write(&photo, b"old").unwrap();
        run("/usr/bin/xattr", &["-w", TAGS, "Holiday", &path]);
        run("/bin/chmod", &["+a", "everyone deny execute", &path]);
        let long_ago = UNIX_EPOCH + Duration::from_secs(1_700_000_000);
        for read in [false, true] {
            stays_on(&photo, long_ago);
            let read = read.then(|| stamp(&photo).unwrap());
            replace_file(&photo, b"new", read).unwrap();
            assert_eq!(
                run("/usr/bin/xattr", &["-p", TAGS, &path]).trim(),
                "Holiday"
            );
            assert!(run("/bin/ls", &["-le", &path]).contains("deny execute"));
            let now = std::fs::metadata(&photo).unwrap().modified().unwrap();
            assert!(millis(now) > millis(long_ago) + 1_000_000);
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
