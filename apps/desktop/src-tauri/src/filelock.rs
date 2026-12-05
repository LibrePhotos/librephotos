use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

static HELD: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
static FREED: Condvar = Condvar::new();
static TEMP_SEQ: AtomicU64 = AtomicU64::new(0);

pub const CHANGED_MEANWHILE: &str =
    "the file was changed by another app while it was being saved; nothing was written, try again";

#[derive(Debug)]
pub struct PathLock {
    keys: Vec<PathBuf>,
}

fn key_of(path: &Path) -> PathBuf {
    std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

pub fn lock(path: &Path) -> PathLock {
    lock_all(&[path])
}

pub fn lock_all(paths: &[&Path]) -> PathLock {
    let mut keys: Vec<PathBuf> = paths.iter().map(|p| key_of(p)).collect();
    keys.sort();
    keys.dedup();
    let mut held = HELD.lock().unwrap_or_else(|e| e.into_inner());
    while keys.iter().any(|k| held.contains(k)) {
        held = FREED.wait(held).unwrap_or_else(|e| e.into_inner());
    }
    held.extend(keys.iter().cloned());
    PathLock { keys }
}

impl Drop for PathLock {
    fn drop(&mut self) {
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

fn temp_name(path: &Path) -> PathBuf {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(format!(
        ".{}-{}.lpview-tmp",
        std::process::id(),
        TEMP_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    PathBuf::from(tmp)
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

#[cfg(unix)]
fn carry_attributes(from: &Path, to: &std::fs::File) {
    let Ok(source) = std::fs::File::open(from) else {
        return;
    };
    #[cfg(target_os = "macos")]
    carry_xattrs_and_acl(&source, to);
    if let Ok(meta) = source.metadata() {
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

fn is_stale_temp(file_name: &str, of: &str) -> bool {
    let Some(rest) = file_name
        .strip_prefix(of)
        .and_then(|r| r.strip_suffix(".lpview-tmp"))
    else {
        return false;
    };
    if rest.is_empty() {
        return true;
    }
    let Some((pid, seq)) = rest.strip_prefix('.').and_then(|r| r.split_once('-')) else {
        return false;
    };
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    digits(pid) && digits(seq) && pid != std::process::id().to_string()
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

fn sweep_stale_temps(path: &Path) {
    let (Some(dir), Some(name)) = (path.parent(), path.file_name()) else {
        return;
    };
    let name = name.to_string_lossy();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if is_stale_temp(&entry.file_name().to_string_lossy(), &name) && old_enough(&entry) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

pub fn replace_file(path: &Path, data: &[u8], read: Option<Stamp>) -> Result<(), String> {
    sweep_stale_temps(path);
    let tmp = temp_name(path);
    if let Err(e) = write_synced(&tmp, data, path) {
        let _ = std::fs::remove_file(&tmp);
        return Err(e.to_string());
    }
    if let Some(read) = read
        && stamp(path).ok() != Some(read)
    {
        let _ = std::fs::remove_file(&tmp);
        return Err(CHANGED_MEANWHILE.into());
    }
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })?;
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
    fn temp_files_another_run_left_behind_are_swept_by_the_next_write() {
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
        replace_file(&photo, b"new", None).unwrap();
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
        assert_ne!(temp_name(&photo), temp_name(&photo));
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
