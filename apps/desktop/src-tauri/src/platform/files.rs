use std::collections::{HashMap, HashSet};
use std::path::{MAIN_SEPARATOR, Path, PathBuf};

use jiff::civil::DateTime;
use jiff::tz::TimeZone;

use crate::formats::{FileKind, kind_of};
use crate::listing::modified_ms;
use crate::xmp::files::{SidecarTimes, is_sidecar, same_stem, sidecar_ms};

#[derive(Debug, Clone, PartialEq)]
pub struct FileStat {
    pub path: String,
    pub folder: String,
    pub name: String,
    pub size: i64,
    pub mtime: i64,
    pub sidecar_ms: Option<i64>,
    pub kind: FileKind,
}

pub fn normalize_dir(p: &str) -> String {
    let p = if cfg!(windows) {
        p.replace('/', "\\")
    } else {
        p.to_string()
    };
    let trimmed = p.trim_end_matches(['\\', '/']);
    if trimmed.is_empty() || trimmed.ends_with(':') {
        return p;
    }
    trimmed.to_string()
}

fn same_path(a: &str, b: &str) -> bool {
    if cfg!(windows) {
        a.eq_ignore_ascii_case(b)
    } else {
        a == b
    }
}

pub fn is_within(path: &str, dir: &str) -> bool {
    if same_path(path, dir) {
        return true;
    }
    let dir = dir.trim_end_matches(MAIN_SEPARATOR);
    path.len() > dir.len()
        && path.as_bytes()[dir.len()] == MAIN_SEPARATOR as u8
        && path.is_char_boundary(dir.len())
        && same_path(&path[..dir.len()], dir)
}

pub fn taken_ms(iso: &str) -> Option<i64> {
    let s = iso.get(..19)?;
    let civil = DateTime::strptime("%Y-%m-%dT%H:%M:%S", s).ok()?;
    TimeZone::UTC
        .to_timestamp(civil)
        .ok()
        .map(|t| t.as_millisecond())
}

#[derive(Default, Debug)]
struct Listing {
    real_dir: PathBuf,
    files: HashSet<String>,
    sidecars: SidecarTimes,
}

impl Listing {
    fn read(dir: &Path) -> Listing {
        let mut out = Listing {
            real_dir: real_path(dir).unwrap_or_else(|| dir.to_path_buf()),
            ..Listing::default()
        };
        let Ok(entries) = std::fs::read_dir(dir) else {
            return out;
        };
        for entry in entries.flatten() {
            if !entry
                .file_type()
                .is_ok_and(|t| t.is_file() || t.is_symlink())
            {
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();
            if is_sidecar(Path::new(&name)) {
                if let Ok(meta) = entry.metadata() {
                    out.sidecars.note(&name, &meta);
                }
            } else {
                if kind_of(Path::new(&name)).is_some() {
                    out.sidecars.note_media(&name);
                }
                out.files.insert(name);
            }
        }
        out
    }

    fn media(&self, dir: &Path, wanted: impl Fn(&str) -> bool) -> Vec<PathBuf> {
        let mut out: Vec<PathBuf> = self
            .files
            .iter()
            .filter(|f| kind_of(Path::new(f)).is_some() && wanted(f))
            .map(|f| dir.join(f))
            .collect();
        out.sort();
        out
    }
}

fn same_name_ignoring_case(a: &std::ffi::OsStr, b: &std::ffi::OsStr) -> bool {
    a.to_string_lossy().to_lowercase() == b.to_string_lossy().to_lowercase()
}

#[cfg(windows)]
fn is_reparse_point(path: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
    std::fs::symlink_metadata(path)
        .is_ok_and(|m| m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0)
}

#[cfg(not(windows))]
fn is_reparse_point(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|m| m.file_type().is_symlink())
}

fn with_real_tail(asked: &Path, real: &Path, reparse: impl Fn(&Path) -> bool) -> PathBuf {
    let asked_parts: Vec<_> = asked.components().collect();
    let real_parts: Vec<_> = real.components().collect();
    let same = asked_parts
        .iter()
        .rev()
        .zip(real_parts.iter().rev())
        .take_while(|(a, r)| {
            matches!((a, r), (std::path::Component::Normal(x), std::path::Component::Normal(y)) if same_name_ignoring_case(x, y))
        })
        .count();
    let differs = asked_parts
        .iter()
        .rev()
        .zip(real_parts.iter().rev())
        .take(same)
        .any(|(a, r)| a != r);
    if !differs {
        return asked.to_path_buf();
    }
    let first = asked_parts.len() - same;
    let below = (first..asked_parts.len())
        .rev()
        .find(|&i| reparse(&asked_parts[..=i].iter().collect::<PathBuf>()))
        .map_or(first, |i| i + 1);
    let same = asked_parts.len() - below;
    let mut out: PathBuf = asked_parts[..asked_parts.len() - same].iter().collect();
    for part in &real_parts[real_parts.len() - same..] {
        out.push(part);
    }
    out
}

#[cfg(windows)]
fn os_real_path(path: &Path) -> Option<PathBuf> {
    let full = std::fs::canonicalize(path).ok()?;
    let s = full.to_string_lossy();
    let plain = if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = s.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        s.into_owned()
    };
    Some(PathBuf::from(plain))
}

#[cfg(target_os = "macos")]
mod mac_path {
    use std::ffi::{CString, OsStr, c_char, c_int};
    use std::os::unix::ffi::OsStrExt;
    use std::path::{Path, PathBuf};

    const O_EVTONLY: c_int = 0x8000;
    const O_CLOEXEC: c_int = 0x0100_0000;
    const F_GETPATH: c_int = 50;
    const MAXPATHLEN: usize = 1024;

    unsafe extern "C" {
        fn open(path: *const c_char, oflag: c_int, ...) -> c_int;
        fn fcntl(fd: c_int, cmd: c_int, ...) -> c_int;
        fn close(fd: c_int) -> c_int;
    }

    pub fn real(path: &Path) -> Option<PathBuf> {
        let c = CString::new(path.as_os_str().as_bytes()).ok()?;
        let mut buf = vec![0u8; MAXPATHLEN];
        let got = unsafe {
            let fd = open(c.as_ptr(), O_EVTONLY | O_CLOEXEC);
            if fd < 0 {
                return None;
            }
            let r = fcntl(fd, F_GETPATH, buf.as_mut_ptr());
            close(fd);
            r
        };
        if got < 0 {
            return None;
        }
        let len = buf.iter().position(|b| *b == 0)?;
        Some(PathBuf::from(OsStr::from_bytes(&buf[..len])))
    }
}

#[cfg(target_os = "macos")]
fn os_real_path(path: &Path) -> Option<PathBuf> {
    mac_path::real(path)
}

#[cfg(not(any(windows, target_os = "macos")))]
fn os_real_path(path: &Path) -> Option<PathBuf> {
    Some(path.to_path_buf())
}

#[cfg(windows)]
pub fn folder_mtimes_reliable(root: &Path) -> bool {
    use windows::Win32::Storage::FileSystem::{GetVolumeInformationW, GetVolumePathNameW};
    use windows::core::HSTRING;
    let mut volume = [0u16; 512];
    let mut fs_name = [0u16; 64];
    let ok = unsafe {
        GetVolumePathNameW(&HSTRING::from(root.as_os_str()), &mut volume).is_ok() && {
            let end = volume.iter().position(|c| *c == 0).unwrap_or(volume.len());
            GetVolumeInformationW(
                &HSTRING::from_wide(&volume[..end]),
                None,
                None,
                None,
                None,
                Some(&mut fs_name),
            )
            .is_ok()
        }
    };
    if !ok {
        return false;
    }
    let end = fs_name
        .iter()
        .position(|c| *c == 0)
        .unwrap_or(fs_name.len());
    let name = String::from_utf16_lossy(&fs_name[..end]).to_ascii_uppercase();
    !matches!(name.as_str(), "FAT" | "FAT12" | "FAT16" | "FAT32" | "EXFAT")
}

#[cfg(not(windows))]
pub fn folder_mtimes_reliable(_root: &Path) -> bool {
    true
}

pub fn real_path(path: &Path) -> Option<PathBuf> {
    std::fs::symlink_metadata(path).ok()?;
    Some(
        os_real_path(path)
            .map(|real| with_real_tail(path, &real, is_reparse_point))
            .filter(|respelled| respelled == path || std::fs::symlink_metadata(respelled).is_ok())
            .unwrap_or_else(|| path.to_path_buf()),
    )
}

pub fn stat_one(path: &Path) -> Option<FileStat> {
    kind_of(path)?;
    let real = real_path(path)?;
    let meta = std::fs::metadata(&real).ok()?;
    file_stat_with(&real, &meta, sidecar_ms(&real))
}

pub fn gone_from(path: &Path, folder: &Path) -> bool {
    let missing =
        std::fs::symlink_metadata(path).is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound);
    missing
        && std::fs::read_dir(folder)
            .is_ok_and(|mut entries| entries.next().is_some_and(|e| e.is_ok()))
}

pub const LISTING_MIN: usize = 16;

#[derive(Default, Debug)]
pub struct DirCache(HashMap<PathBuf, Listing>);

impl DirCache {
    fn listing(&mut self, dir: &Path) -> &Listing {
        self.0
            .entry(dir.to_path_buf())
            .or_insert_with(|| Listing::read(dir))
    }

    pub fn stat(&mut self, path: &Path) -> Option<FileStat> {
        kind_of(path)?;
        let (dir, name) = (path.parent()?, path.file_name()?.to_string_lossy());
        let listing = self.listing(dir);
        if !listing.files.contains(name.as_ref()) {
            return stat_one(path);
        }
        let real = listing.real_dir.join(name.as_ref());
        let meta = std::fs::metadata(&real).ok()?;
        file_stat_with(&real, &meta, listing.sidecars.of(&name))
    }

    pub fn media_of_sidecar(&mut self, sidecar: &Path) -> Vec<PathBuf> {
        let (Some(dir), Some(name)) = (sidecar.parent(), sidecar.file_name()) else {
            return Vec::new();
        };
        let name = name.to_string_lossy();
        let listing = self.listing(dir);
        listing.media(dir, |f| listing.sidecars.belongs(&name, f))
    }

    pub fn videos_beside(&mut self, picture: &Path) -> Vec<PathBuf> {
        let (Some(dir), Some(name)) = (picture.parent(), picture.file_name()) else {
            return Vec::new();
        };
        let listing = self.listing(dir);
        listing.media(dir, |f| {
            kind_of(Path::new(f)) == Some(FileKind::Video)
                && same_stem(Path::new(f), Path::new(name))
        })
    }
}

pub fn stat_many(paths: &[String]) -> Vec<Option<FileStat>> {
    let mut per_dir: HashMap<PathBuf, usize> = HashMap::new();
    for p in paths {
        if let Some(dir) = Path::new(p).parent() {
            *per_dir.entry(dir.to_path_buf()).or_default() += 1;
        }
    }
    let mut dirs = DirCache::default();
    paths
        .iter()
        .map(|p| {
            let path = Path::new(p);
            let many = path
                .parent()
                .is_some_and(|d| per_dir.get(d).is_some_and(|n| *n >= LISTING_MIN));
            if many {
                dirs.stat(path)
            } else {
                stat_one(path)
            }
        })
        .collect()
}

fn file_stat_with(
    path: &Path,
    meta: &std::fs::Metadata,
    sidecar_ms: Option<i64>,
) -> Option<FileStat> {
    let kind = kind_of(path)?;
    meta.is_file().then(|| FileStat {
        path: path.to_string_lossy().into_owned(),
        folder: path
            .parent()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
        name: path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        size: meta.len() as i64,
        mtime: modified_ms(meta),
        sidecar_ms,
        kind,
    })
}

pub fn skip_dir(name: &str) -> bool {
    name.starts_with('.')
        || name.eq_ignore_ascii_case("$RECYCLE.BIN")
        || name.eq_ignore_ascii_case("System Volume Information")
        || name == "@eaDir"
}

pub enum Visit {
    File(FileStat),
    Dir {
        path: String,
        mtime: i64,
        skipped: bool,
    },
}

pub fn walk_each(dir: &Path, mut f: impl FnMut(FileStat) -> bool) -> std::io::Result<()> {
    walk_since(dir, None, |v| match v {
        Visit::File(s) => f(s),
        Visit::Dir { .. } => true,
    })
}

pub fn walk_since(
    dir: &Path,
    since: Option<&HashMap<String, i64>>,
    mut f: impl FnMut(Visit) -> bool,
) -> std::io::Result<()> {
    let mut stack = vec![dir.to_path_buf()];
    let mut first = true;
    while let Some(d) = stack.pop() {
        let mtime = std::fs::metadata(&d).map(|m| modified_ms(&m)).unwrap_or(0);
        let entries = match std::fs::read_dir(&d) {
            Ok(e) => e,
            Err(e) if first => return Err(e),
            Err(_) => continue,
        };
        first = false;
        let path = d.to_string_lossy().into_owned();
        let skipped = since.is_some_and(|m| m.get(&path) == Some(&mtime));
        if !f(Visit::Dir {
            path,
            mtime,
            skipped,
        }) {
            return Ok(());
        }
        let mut media = Vec::new();
        let mut sidecars = SidecarTimes::default();
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else { continue };
            let path = entry.path();
            if ft.is_dir() {
                if !skip_dir(&entry.file_name().to_string_lossy()) {
                    stack.push(path);
                }
            } else if skipped {
                continue;
            } else if ft.is_file() && is_sidecar(&path) {
                if let Ok(meta) = entry.metadata() {
                    sidecars.note(&entry.file_name().to_string_lossy(), &meta);
                }
            } else if ft.is_file() && kind_of(&path).is_some() {
                sidecars.note_media(&entry.file_name().to_string_lossy());
                media.push(entry);
            }
        }
        for entry in media {
            let path = entry.path();
            let side = sidecars.of(&entry.file_name().to_string_lossy());
            if let Ok(meta) = entry.metadata()
                && let Some(s) = file_stat_with(&path, &meta, side)
                && !f(Visit::File(s))
            {
                return Ok(());
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_is_gone_only_from_a_folder_that_can_be_read_and_still_holds_something() {
        let base = std::env::temp_dir().join(format!("lpview-gone-{}", std::process::id()));
        let root = base.join("root");
        std::fs::create_dir_all(&root).unwrap();
        let (a, b) = (root.join("a.jpg"), root.join("b.jpg"));
        std::fs::write(&a, b"x").unwrap();
        assert!(!gone_from(&a, &root), "it is there");
        assert!(gone_from(&b, &root));
        assert!(gone_from(&root.join("sub").join("b.jpg"), &root));
        std::fs::remove_file(&a).unwrap();
        assert!(
            !gone_from(&b, &root),
            "an empty folder may be an unmounted drive"
        );
        std::fs::remove_dir_all(&base).unwrap();
        assert!(!gone_from(&b, &root), "the folder itself is away");
    }

    #[test]
    fn a_real_path_corrects_only_the_components_that_differ_in_case() {
        let s = MAIN_SEPARATOR;
        let asked = PathBuf::from(format!("C:{s}Users{s}RUNNER~1{s}lib{s}trip{s}\u{e4}.jpg"));
        let real = PathBuf::from(format!(
            "C:{s}Users{s}runneradmin{s}lib{s}Trip{s}\u{c4}.jpg"
        ));
        assert_eq!(
            with_real_tail(&asked, &real, |_| false),
            PathBuf::from(format!("C:{s}Users{s}RUNNER~1{s}lib{s}Trip{s}\u{c4}.jpg"))
        );
        let elsewhere = PathBuf::from(format!("D:{s}store{s}x.jpg"));
        assert_eq!(with_real_tail(&asked, &elsewhere, |_| false), asked);
    }

    #[test]
    fn case_is_taken_only_from_below_the_deepest_reparse_point() {
        let s = MAIN_SEPARATOR;
        let asked = PathBuf::from(format!("C:{s}lib{s}photos{s}trip{s}a.jpg"));
        let real = PathBuf::from(format!("C:{s}data{s}Photos{s}Trip{s}a.jpg"));
        let junction = PathBuf::from(format!("C:{s}lib{s}photos"));
        assert_eq!(
            with_real_tail(&asked, &real, |p| p == junction.as_path()),
            PathBuf::from(format!("C:{s}lib{s}photos{s}Trip{s}a.jpg"))
        );
        assert_eq!(
            with_real_tail(&asked, &real, |_| false),
            PathBuf::from(format!("C:{s}lib{s}Photos{s}Trip{s}a.jpg"))
        );
    }

    #[test]
    fn paths_within() {
        let s = MAIN_SEPARATOR;
        let root = format!("C:{s}Pics");
        assert!(is_within(&format!("{root}{s}a.jpg"), &root));
        assert!(is_within(&root, &root));
        assert!(!is_within(&format!("C:{s}Pictures{s}a.jpg"), &root));
        assert_eq!(normalize_dir(&format!("{root}{s}")), root);
    }

    #[test]
    fn dates() {
        assert_eq!(taken_ms("1970-01-01T00:00:01"), Some(1000));
        assert_eq!(
            taken_ms("2023-03-15T10:00:00.123+02:00"),
            taken_ms("2023-03-15T10:00:00")
        );
        assert_eq!(taken_ms("junk"), None);
    }
}
