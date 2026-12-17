use std::collections::HashMap;
use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;

use x11rb::connection::RequestConnection;

use crate::texts::tr;

pub const DESKTOP_FILE: &str = "librephotos-viewer.desktop";
const TAURI_LINUX: &str = include_str!("../tauri.linux.conf.json");
const SYSTEM_DATA_DIRS: &str = "/usr/local/share:/usr/share";
const SHARED_MEMORY_RENDERER: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";
const OPENING: Duration = Duration::from_secs(3);
const APPIMAGE_ONLY: &[&str] = &[
    "GDK_BACKEND",
    "GTK_THEME",
    "GTK_IM_MODULE_FILE",
    "GST_PLUGIN_PATH_1_0",
    "GST_PLUGIN_SYSTEM_PATH_1_0",
    "GST_REGISTRY_1_0",
    "GST_REGISTRY_FORK",
];

pub fn without_app_dir(
    vars: impl Iterator<Item = (OsString, OsString)>,
    app_dir: &Path,
) -> HashMap<OsString, OsString> {
    let inside = app_dir.to_string_lossy();
    vars.filter(|(name, _)| !APPIMAGE_ONLY.iter().any(|only| name == *only))
        .filter_map(|(name, value)| {
            if !value.to_string_lossy().contains(&*inside) {
                return Some((name, value));
            }
            let kept = std::env::split_paths(&value).filter(|part| !part.starts_with(app_dir));
            let value = std::env::join_paths(kept).ok().filter(|v| !v.is_empty())?;
            Some((name, value))
        })
        .collect()
}

fn app_dir() -> Option<PathBuf> {
    std::env::var_os("APPIMAGE")?;
    std::env::var_os("APPDIR")
        .filter(|d| !d.is_empty())
        .map(PathBuf::from)
}

fn usable_gpu(devices: &Path) -> bool {
    std::fs::read_dir(devices)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|device| device.file_name().to_string_lossy().starts_with("renderD"))
        .any(|device| {
            std::fs::OpenOptions::new()
                .read(true)
                .write(true)
                .open(device.path())
                .is_ok()
        })
}

fn on_wayland(display: Option<OsString>, backend: Option<OsString>) -> bool {
    display.is_some_and(|d| !d.is_empty())
        && !backend.is_some_and(|b| b.to_string_lossy().starts_with("x11"))
}

fn x_server_shares_buffers() -> bool {
    x11rb::connect(None).is_ok_and(|(server, _)| {
        server
            .extension_information("DRI3")
            .is_ok_and(|found| found.is_some())
    })
}

pub fn choose_renderer() {
    if std::env::var_os(SHARED_MEMORY_RENDERER).is_some() {
        return;
    }
    let var = std::env::var_os;
    let shared = usable_gpu(Path::new("/dev/dri"))
        && (on_wayland(var("WAYLAND_DISPLAY"), var("GDK_BACKEND")) || x_server_shares_buffers());
    if !shared {
        unsafe {
            std::env::set_var(SHARED_MEMORY_RENDERER, "1");
        }
    }
}

pub fn appimage_start_dir() -> Option<PathBuf> {
    app_dir()?;
    ["OWD", "PWD"]
        .into_iter()
        .filter_map(std::env::var_os)
        .map(PathBuf::from)
        .find(|d| d.is_absolute())
}

pub fn enter_start_dir() -> Option<PathBuf> {
    let app_folder = std::env::current_dir().ok()?;
    std::env::set_current_dir(appimage_start_dir()?).ok()?;
    Some(app_folder)
}

pub fn back_to(folder: Option<PathBuf>) -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("start-dir")
        .setup(move |_app, _api| {
            if let Some(folder) = folder {
                std::env::set_current_dir(folder)?;
            }
            Ok(())
        })
        .build()
}

pub fn outside_path() -> Option<OsString> {
    match app_dir() {
        Some(dir) => without_app_dir(std::env::vars_os(), &dir).remove(OsStr::new("PATH")),
        None => std::env::var_os("PATH"),
    }
}

pub fn command(program: impl AsRef<OsStr>) -> Command {
    let mut command = Command::new(program);
    if let Some(dir) = app_dir() {
        command
            .env_clear()
            .envs(without_app_dir(std::env::vars_os(), &dir));
    }
    command
}

pub fn open(target: impl AsRef<OsStr>) -> Result<(), String> {
    started(command("xdg-open").arg(target))
}

fn started(command: &mut Command) -> Result<(), String> {
    let mut child = command.spawn().map_err(|e| format!("xdg-open: {e}"))?;
    let (ended, result) = std::sync::mpsc::channel();
    let _ = std::thread::Builder::new()
        .name("lpview-xdg-open".into())
        .spawn(move || ended.send(child.wait()));
    match result.recv_timeout(OPENING) {
        Ok(Ok(status)) if !status.success() => Err(tr(
            "no installed program can open it",
            "kein installiertes Programm kann das öffnen",
            "aucun programme installé ne peut l’ouvrir",
        )
        .into()),
        _ => Ok(()),
    }
}

static CLIPBOARD: Mutex<Option<arboard::Clipboard>> = Mutex::new(None);

pub fn with_clipboard(
    f: impl FnOnce(&mut arboard::Clipboard) -> Result<(), arboard::Error>,
) -> Result<(), String> {
    let mut kept = CLIPBOARD.lock().unwrap_or_else(|e| e.into_inner());
    if kept.is_none() {
        *kept = Some(arboard::Clipboard::new().map_err(|e| e.to_string())?);
    }
    kept.as_mut().map_or(Ok(()), f).map_err(|e| e.to_string())
}

pub fn let_go_of_clipboard() {
    *CLIPBOARD.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

pub fn show_in_folder(path: &Path) -> Result<(), String> {
    let selected = tauri::Url::from_file_path(path)
        .ok()
        .is_some_and(|url| select_in_file_manager(url.as_str()).is_ok());
    if selected {
        return Ok(());
    }
    open(path.parent().unwrap_or(path))
}

fn select_in_file_manager(uri: &str) -> Result<(), dbus::Error> {
    let bus = dbus::blocking::Connection::new_session()?;
    let files = bus.with_proxy(
        "org.freedesktop.FileManager1",
        "/org/freedesktop/FileManager1",
        Duration::from_secs(5),
    );
    files.method_call(
        "org.freedesktop.FileManager1",
        "ShowItems",
        (vec![uri], String::new()),
    )
}

pub fn picture_types() -> Vec<String> {
    let config: serde_json::Value = serde_json::from_str(TAURI_LINUX).unwrap_or_default();
    config["bundle"]["fileAssociations"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|a| a["mimeType"].as_str().map(str::to_owned))
        .collect()
}

fn data_dirs() -> Vec<PathBuf> {
    let set = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty());
    let own = set("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| set("HOME").map(|h| PathBuf::from(h).join(".local/share")));
    let shared = set("XDG_DATA_DIRS").unwrap_or_else(|| SYSTEM_DATA_DIRS.into());
    own.into_iter()
        .chain(std::env::split_paths(&shared))
        .collect()
}

fn installed(dirs: &[PathBuf]) -> bool {
    dirs.iter()
        .any(|d| d.join("applications").join(DESKTOP_FILE).is_file())
}

pub fn become_default_viewer() -> Result<(), String> {
    let dirs = data_dirs();
    if app_dir().is_some() || !installed(&dirs) {
        return Err(tr(
            "use your file manager's Open with on a picture instead",
            "wähle die App stattdessen im Dateimanager über Öffnen mit bei einem Bild",
            "utilisez plutôt Ouvrir avec sur une image dans votre gestionnaire de fichiers",
        )
        .into());
    }
    let status = command("xdg-mime")
        .arg("default")
        .arg(DESKTOP_FILE)
        .args(picture_types())
        .status()
        .map_err(|e| format!("xdg-mime: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("xdg-mime: {status}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_gpu_counts_when_its_render_device_opens() {
        let devices = std::env::temp_dir().join(format!("lpview-dri-{}", std::process::id()));
        assert!(!usable_gpu(&devices));
        std::fs::create_dir_all(&devices).unwrap();
        std::fs::write(devices.join("card0"), b"").unwrap();
        assert!(!usable_gpu(&devices));
        std::fs::write(devices.join("renderD128"), b"").unwrap();
        assert!(usable_gpu(&devices));
        std::fs::remove_dir_all(&devices).unwrap();
    }

    #[test]
    fn a_failed_start_is_reported_and_a_running_program_is_left_alone() {
        assert!(started(&mut Command::new("true")).is_ok());
        assert!(started(&mut Command::new("false")).is_err());
        assert!(started(&mut Command::new("lpview-no-such-program")).is_err());
        assert!(started(Command::new("sleep").arg("5")).is_ok());
    }

    #[test]
    fn wayland_is_used_unless_x11_is_asked_for() {
        let some = |s: &str| Some(OsString::from(s));
        assert!(on_wayland(some("wayland-0"), None));
        assert!(on_wayland(some("wayland-0"), some("wayland,x11")));
        assert!(!on_wayland(some("wayland-0"), some("x11")));
        assert!(!on_wayland(some(""), None));
        assert!(!on_wayland(None, None));
    }

    #[test]
    fn a_program_started_from_the_appimage_sees_nothing_of_it() {
        let vars = [
            ("HOME", "/home/u"),
            (
                "XDG_DATA_DIRS",
                "/tmp/.mount_x/usr/share:/usr/share:/opt/share",
            ),
            (
                "GDK_PIXBUF_MODULE_FILE",
                "/tmp/.mount_x/usr/lib/loaders.cache",
            ),
            ("GDK_BACKEND", "x11"),
            ("LD_LIBRARY_PATH", "/tmp/.mount_x/usr/lib"),
            ("ODD", "a:b::c"),
        ];
        let vars = vars.map(|(n, v)| (OsString::from(n), OsString::from(v)));
        let clean = without_app_dir(vars.into_iter(), Path::new("/tmp/.mount_x"));
        let get = |n: &str| clean.get(OsStr::new(n)).and_then(|v| v.to_str());
        assert_eq!(get("XDG_DATA_DIRS"), Some("/usr/share:/opt/share"));
        assert_eq!(get("ODD"), Some("a:b::c"));
        assert_eq!(get("HOME"), Some("/home/u"));
        assert_eq!(clean.len(), 3, "{clean:?}");
    }

    #[test]
    fn every_picture_and_raw_format_the_other_systems_register_has_a_type() {
        let types = picture_types();
        let config: serde_json::Value = serde_json::from_str(TAURI_LINUX).unwrap();
        let shared: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let extensions = |config: &serde_json::Value| {
            let mut all: Vec<String> = config["bundle"]["fileAssociations"]
                .as_array()
                .unwrap()
                .iter()
                .flat_map(|a| a["ext"].as_array().unwrap())
                .map(|e| e.as_str().unwrap().to_owned())
                .collect();
            all.sort();
            all
        };
        assert_eq!(extensions(&config), extensions(&shared));
        assert_eq!(
            types.len(),
            config["bundle"]["fileAssociations"]
                .as_array()
                .unwrap()
                .len()
        );
        for wanted in ["image/jpeg", "image/heif", "image/x-canon-cr3"] {
            assert!(types.iter().any(|t| t == wanted), "{wanted}: {types:?}");
        }
    }
}
