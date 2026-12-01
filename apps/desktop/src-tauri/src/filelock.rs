use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Condvar, Mutex};
use std::time::SystemTime;

static HELD: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
static FREED: Condvar = Condvar::new();
static TEMP_SEQ: AtomicU64 = AtomicU64::new(0);

pub const CHANGED_MEANWHILE: &str =
    "the file was changed by another app while it was being saved; nothing was written, try again";

#[derive(Debug)]
pub struct PathLock {
    key: PathBuf,
}

fn key_of(path: &Path) -> PathBuf {
    std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

pub fn lock(path: &Path) -> PathLock {
    let key = key_of(path);
    let mut held = HELD.lock().unwrap_or_else(|e| e.into_inner());
    while held.contains(&key) {
        held = FREED.wait(held).unwrap_or_else(|e| e.into_inner());
    }
    held.push(key.clone());
    PathLock { key }
}

pub fn is_locked(path: &Path) -> bool {
    let key = key_of(path);
    HELD.lock()
        .unwrap_or_else(|e| e.into_inner())
        .contains(&key)
}

impl Drop for PathLock {
    fn drop(&mut self) {
        let mut held = HELD.lock().unwrap_or_else(|e| e.into_inner());
        held.retain(|k| k != &self.key);
        FREED.notify_all();
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Stamp {
    len: u64,
    modified: Option<SystemTime>,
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

fn write_synced(tmp: &Path, data: &[u8]) -> std::io::Result<()> {
    let mut f = std::fs::File::create(tmp)?;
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

pub fn replace_file(path: &Path, data: &[u8], read: Option<Stamp>) -> Result<(), String> {
    let tmp = temp_name(path);
    if let Err(e) = write_synced(&tmp, data) {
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
}
