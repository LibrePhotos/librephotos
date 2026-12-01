use std::collections::HashMap;
use std::path::{MAIN_SEPARATOR, Path, PathBuf};

use jiff::civil::DateTime;
use jiff::tz::TimeZone;

use crate::formats::{FileKind, kind_of};
use crate::listing::modified_ms;
use crate::xmp::files::{SidecarTimes, is_sidecar, names_match, sidecar_names};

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
    files: Vec<String>,
    sidecars: SidecarTimes,
}

impl Listing {
    fn read(dir: &Path) -> Listing {
        let mut out = Listing::default();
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
                out.files.push(name);
            }
        }
        out
    }

    fn on_disk(&self, name: &str) -> Option<&str> {
        if let Some(exact) = self.files.iter().find(|f| *f == name) {
            return Some(exact);
        }
        let mut folded = self.files.iter().filter(|f| f.eq_ignore_ascii_case(name));
        match (folded.next(), folded.next()) {
            (Some(only), None) => Some(only),
            _ => None,
        }
    }
}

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
        let real = match listing.on_disk(&name) {
            Some(real) if real == name => dir.join(real),
            Some(real) if std::fs::metadata(path).is_ok() => dir.join(real),
            Some(_) => return None,
            None => path.to_path_buf(),
        };
        let meta = std::fs::metadata(&real).ok()?;
        let side = real
            .file_name()
            .and_then(|n| listing.sidecars.of(&n.to_string_lossy()));
        file_stat_with(&real, &meta, side)
    }

    pub fn media_of_sidecar(&mut self, sidecar: &Path) -> Vec<PathBuf> {
        let (Some(dir), Some(name)) = (sidecar.parent(), sidecar.file_name()) else {
            return Vec::new();
        };
        let name = name.to_string_lossy();
        let listing = self.listing(dir);
        let mut out: Vec<PathBuf> = listing
            .files
            .iter()
            .filter(|f| {
                kind_of(Path::new(f)).is_some()
                    && sidecar_names(f).iter().any(|n| names_match(n, &name))
            })
            .map(|f| dir.join(f))
            .collect();
        out.sort();
        out
    }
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

pub fn walk_each(dir: &Path, mut f: impl FnMut(FileStat) -> bool) -> std::io::Result<()> {
    let mut stack = vec![dir.to_path_buf()];
    let mut first = true;
    while let Some(d) = stack.pop() {
        let entries = match std::fs::read_dir(&d) {
            Ok(e) => e,
            Err(e) if first => return Err(e),
            Err(_) => continue,
        };
        first = false;
        let mut media = Vec::new();
        let mut sidecars = SidecarTimes::default();
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else { continue };
            let path = entry.path();
            if ft.is_dir() {
                if !skip_dir(&entry.file_name().to_string_lossy()) {
                    stack.push(path);
                }
            } else if ft.is_file() && is_sidecar(&path) {
                if let Ok(meta) = entry.metadata() {
                    sidecars.note(&entry.file_name().to_string_lossy(), &meta);
                }
            } else if ft.is_file() && kind_of(&path).is_some() {
                media.push(entry);
            }
        }
        for entry in media {
            let path = entry.path();
            let side = sidecars.of(&entry.file_name().to_string_lossy());
            if let Ok(meta) = entry.metadata()
                && let Some(s) = file_stat_with(&path, &meta, side)
                && !f(s)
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
