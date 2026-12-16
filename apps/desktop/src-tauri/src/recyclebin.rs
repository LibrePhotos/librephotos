use std::collections::HashMap;
use std::path::Path;

pub fn unverified(paths: &[String]) -> Vec<String> {
    let mut bins: HashMap<String, Option<Bin>> = HashMap::new();
    paths
        .iter()
        .filter(|path| !recycles(Path::new(path.as_str()), &mut bins))
        .cloned()
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bin {
    pub nuke: bool,
    pub capacity_bytes: u64,
}

const MB: u64 = 1024 * 1024;
const FIRST_40_GB: u64 = 40 * 1024 * MB;

pub fn default_capacity(volume_bytes: u64) -> u64 {
    if volume_bytes <= FIRST_40_GB {
        volume_bytes / 10
    } else {
        FIRST_40_GB / 10 + (volume_bytes - FIRST_40_GB) / 20
    }
}

pub fn capacity_of(max_mb: Option<u32>, policy_percent: Option<u32>, volume_bytes: u64) -> u64 {
    match (policy_percent, max_mb) {
        (Some(percent), _) => volume_bytes / 100 * u64::from(percent.min(100)),
        (None, Some(mb)) => u64::from(mb) * MB,
        (None, None) => default_capacity(volume_bytes),
    }
}

pub fn takes(bin: Option<Bin>, size: u64) -> bool {
    matches!(bin, Some(b) if !b.nuke && size <= b.capacity_bytes)
}

pub fn local_path(canonical: &str) -> Option<String> {
    if canonical.starts_with(r"\\?\UNC\") {
        return None;
    }
    let plain = canonical.strip_prefix(r"\\?\").unwrap_or(canonical);
    if plain.starts_with(r"\\") {
        return None;
    }
    Some(plain.to_string())
}

#[cfg(windows)]
fn recycles(path: &Path, bins: &mut HashMap<String, Option<Bin>>) -> bool {
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    let Ok(real) = std::fs::canonicalize(path) else {
        return false;
    };
    let Some(real) = local_path(&real.to_string_lossy()) else {
        return false;
    };
    let given = volume_of(path);
    let actual = volume_of(Path::new(&real));
    if given.is_empty() || !given.eq_ignore_ascii_case(&actual) {
        return false;
    }
    let bin = *bins
        .entry(actual.to_ascii_lowercase())
        .or_insert_with(|| bin_of(&actual));
    takes(bin, meta.len())
}

#[cfg(not(windows))]
fn recycles(path: &Path, _bins: &mut HashMap<String, Option<Bin>>) -> bool {
    path.exists()
}

#[cfg(windows)]
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}

#[cfg(windows)]
fn until_nul(buffer: &[u16]) -> String {
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..end])
}

#[cfg(windows)]
fn volume_of(path: &Path) -> String {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::Storage::FileSystem::GetVolumePathNameW;
    use windows::core::PCWSTR;
    let name: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut root = [0u16; 1024];
    match unsafe { GetVolumePathNameW(PCWSTR(name.as_ptr()), &mut root) } {
        Ok(()) => until_nul(&root),
        Err(_) => String::new(),
    }
}

#[cfg(windows)]
const DRIVE_FIXED: u32 = 3;

#[cfg(windows)]
fn bin_of(volume: &str) -> Option<Bin> {
    use windows::Win32::Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDriveTypeW, GetVolumeNameForVolumeMountPointW,
    };
    use windows::core::PCWSTR;
    let root = wide(volume);
    if unsafe { GetDriveTypeW(PCWSTR(root.as_ptr())) } != DRIVE_FIXED {
        return None;
    }
    if policy_dword("NoRecycleFiles") == Some(1) {
        return None;
    }
    let mut name = [0u16; 64];
    unsafe { GetVolumeNameForVolumeMountPointW(PCWSTR(root.as_ptr()), &mut name) }.ok()?;
    let name = until_nul(&name);
    let guid = name.find('{').and_then(|start| {
        name[start..]
            .find('}')
            .map(|end| name[start..start + end + 1].to_string())
    })?;
    let mut total = 0u64;
    unsafe {
        GetDiskFreeSpaceExW(
            PCWSTR(root.as_ptr()),
            None,
            Some(&mut total as *mut u64),
            None,
        )
    }
    .ok()?;
    let key =
        format!(r"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket\Volume\{guid}");
    let nuke = user_dword(&key, "NukeOnDelete") == Some(1);
    let capacity = capacity_of(
        user_dword(&key, "MaxCapacity"),
        policy_dword("RecycleBinSize"),
        total,
    );
    Some(Bin {
        nuke,
        capacity_bytes: capacity,
    })
}

#[cfg(windows)]
fn dword(root: windows::Win32::System::Registry::HKEY, key: &str, value: &str) -> Option<u32> {
    use windows::Win32::System::Registry::{RRF_RT_REG_DWORD, RegGetValueW};
    use windows::core::PCWSTR;
    let key = wide(key);
    let value = wide(value);
    let mut data = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    unsafe {
        RegGetValueW(
            root,
            PCWSTR(key.as_ptr()),
            PCWSTR(value.as_ptr()),
            RRF_RT_REG_DWORD,
            None,
            Some((&mut data as *mut u32).cast()),
            Some(&mut size),
        )
    }
    .ok()
    .ok()
    .map(|()| data)
}

#[cfg(windows)]
fn user_dword(key: &str, value: &str) -> Option<u32> {
    dword(
        windows::Win32::System::Registry::HKEY_CURRENT_USER,
        key,
        value,
    )
}

#[cfg(windows)]
fn policy_dword(value: &str) -> Option<u32> {
    use windows::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    const POLICY: &str = r"Software\Microsoft\Windows\CurrentVersion\Policies\Explorer";
    dword(HKEY_LOCAL_MACHINE, POLICY, value).or_else(|| dword(HKEY_CURRENT_USER, POLICY, value))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_default_bin_is_a_tenth_of_the_first_40_gb_and_a_twentieth_of_the_rest() {
        assert_eq!(default_capacity(20 * 1024 * MB), 2 * 1024 * MB);
        assert_eq!(
            default_capacity(240 * 1024 * MB),
            4 * 1024 * MB + 10 * 1024 * MB
        );
    }

    #[test]
    fn a_policy_size_wins_over_the_bin_setting() {
        let volume = 100 * 1024 * MB;
        assert_eq!(capacity_of(Some(500), None, volume), 500 * MB);
        assert_eq!(capacity_of(Some(500), Some(10), volume), 10 * 1024 * MB);
        assert_eq!(capacity_of(None, None, volume), default_capacity(volume));
    }

    #[test]
    fn a_file_goes_to_the_bin_only_when_it_is_on_and_big_enough() {
        let bin = Bin {
            nuke: false,
            capacity_bytes: 10 * MB,
        };
        assert!(takes(Some(bin), 10 * MB));
        assert!(!takes(Some(bin), 10 * MB + 1));
        assert!(!takes(Some(Bin { nuke: true, ..bin }), 1));
        assert!(!takes(None, 1));
    }

    #[test]
    fn network_paths_have_no_local_bin() {
        assert_eq!(
            local_path(r"\\?\C:\Pictures\a.jpg").as_deref(),
            Some(r"C:\Pictures\a.jpg")
        );
        assert_eq!(local_path(r"\\?\UNC\nas\share\a.jpg"), None);
        assert_eq!(local_path(r"\\nas\share\a.jpg"), None);
    }

    #[test]
    fn a_missing_file_is_never_counted_as_recycled() {
        let missing = std::env::temp_dir()
            .join("lpview-no-such-file.jpg")
            .to_string_lossy()
            .to_string();
        assert_eq!(unverified(std::slice::from_ref(&missing)), vec![missing]);
    }

    #[cfg(windows)]
    #[test]
    fn a_small_file_on_a_fixed_drive_goes_to_the_bin() {
        let here = std::env::current_dir()
            .unwrap()
            .join("Cargo.toml")
            .to_string_lossy()
            .to_string();
        assert!(unverified(&[here]).is_empty());
    }
}
