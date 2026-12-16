use std::ffi::{OsStr, OsString};
use std::io::{self, Read};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::freedesktop;

mod convert;
mod running;

pub use convert::{Turns, convert};
use running::Running;

const USUAL_FOLDERS: &[&str] = &["/usr/local/bin", "/usr/bin"];
const FORMATS: &str = "mov,matroska,avi,mpegts,mpeg,asf";
const CHECK_TIME: Duration = Duration::from_secs(30);
const CHECK_SECONDS: &str = "0.2";
const MAX_LOG: u64 = 256 * 1024;
const LONG_EDGE: u32 = 1280;
const OUTPUT_STREAMS: &[&str] = &[
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-sn",
    "-dn",
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
];
const VIDEO: &[&str] = &[
    "-c:v",
    "libvpx",
    "-deadline",
    "realtime",
    "-cpu-used",
    "16",
    "-threads",
    "1",
    "-b:v",
    "5M",
    "-maxrate",
    "8M",
    "-bufsize",
    "10M",
    "-g",
    "60",
];
const SOUND: &[&str] = &["-c:a", "libvorbis", "-q:a", "5", "-ar", "48000", "-ac", "2"];

const NO_CODEC: &[&str] = &[
    "no decoder found for",
    "does not include a",
    "not found for input stream",
    "Decoder not found",
    "Error while opening decoder",
    "Unknown encoder",
    "Encoder not found",
];

static PLAYS: Mutex<Option<PathBuf>> = Mutex::new(None);

#[derive(Clone, Debug, PartialEq)]
pub enum Source {
    File(PathBuf),
    Server(String),
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(
    tag = "state",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Player {
    Ready { seconds: Option<f64> },
    Missing { install: Option<&'static str> },
    Incomplete { install: Option<&'static str> },
    Broken,
}

pub fn install_command(os_release: &str, image_based: bool) -> Option<&'static str> {
    let value = |key: &str| {
        os_release
            .lines()
            .find_map(|l| l.strip_prefix(key)?.strip_prefix('='))
            .map(|v| v.trim_matches(['"', '\'']).to_ascii_lowercase())
            .unwrap_or_default()
    };
    if image_based {
        return None;
    }
    let (id, like) = (value("ID"), value("ID_LIKE"));
    if id == "fedora" {
        return Some(
            "sudo dnf install https://mirrors.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm && sudo dnf install --allowerasing ffmpeg libheif-freeworld",
        );
    }
    std::iter::once(id.as_str())
        .chain(like.split_whitespace())
        .find_map(|family| match family {
            "debian" | "ubuntu" => Some("sudo apt install ffmpeg"),
            "arch" => Some("sudo pacman -S ffmpeg"),
            "suse" | "opensuse" => Some("sudo zypper install opi && opi codecs"),
            _ => None,
        })
}

fn install_here() -> Option<&'static str> {
    let os_release = std::fs::read_to_string("/etc/os-release")
        .or_else(|_| std::fs::read_to_string("/usr/lib/os-release"))
        .unwrap_or_default();
    install_command(&os_release, Path::new("/run/ostree-booted").exists())
}

fn programs(path: Option<&OsStr>) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = Vec::new();
    let folders = path
        .map(|p| std::env::split_paths(p).collect::<Vec<_>>())
        .unwrap_or_default()
        .into_iter()
        .filter(|folder| folder.is_absolute())
        .chain(USUAL_FOLDERS.iter().map(PathBuf::from));
    for folder in folders {
        let Ok(program) = folder.join("ffmpeg").canonicalize() else {
            continue;
        };
        let runs = program
            .metadata()
            .is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0);
        if runs && !found.contains(&program) {
            found.push(program);
        }
    }
    found
}

fn installed() -> Vec<PathBuf> {
    programs(freedesktop::outside_path().as_deref())
}

fn input(source: &Source, from: f64, limit: Option<&str>) -> Vec<OsString> {
    let (protocols, address) = match source {
        Source::File(path) => {
            let mut address = OsString::from("file:");
            address.push(path);
            ("file", address)
        }
        Source::Server(address) => ("http,tcp", address.into()),
    };
    let mut args: Vec<OsString> = [
        "-hide_banner",
        "-nostdin",
        "-nostats",
        "-protocol_whitelist",
        protocols,
        "-format_whitelist",
        FORMATS,
    ]
    .map(OsString::from)
    .into();
    if from > 0.0 {
        args.extend(["-ss".into(), format!("{from:.3}").into()]);
    }
    if let Some(seconds) = limit {
        args.extend(["-t".into(), seconds.into()]);
    }
    args.extend(["-i".into(), address]);
    args
}

fn output() -> Vec<OsString> {
    let scale = format!(
        "scale=w='if(gte(iw,ih),trunc(min({LONG_EDGE},iw)/2)*2,-2)':h='if(gte(iw,ih),-2,trunc(min({LONG_EDGE},ih)/2)*2)':flags=fast_bilinear"
    );
    let filter = ["-vf", &scale, "-pix_fmt", "yuv420p", "-fpsmax", "30"];
    OUTPUT_STREAMS
        .iter()
        .chain(&filter)
        .chain(VIDEO)
        .chain(SOUND)
        .map(OsString::from)
        .collect()
}

fn seconds_in(log: &str) -> Option<f64> {
    let time = log.split("Duration: ").nth(1)?.split(',').next()?.trim();
    let mut seconds = 0.0;
    for part in time.split(':') {
        seconds = seconds * 60.0 + part.parse::<f64>().ok()?;
    }
    (seconds > 0.0).then_some(seconds)
}

#[derive(Debug, PartialEq)]
enum Verdict {
    Plays(Option<f64>),
    LacksCodec,
    Unreadable,
}

fn verdict(worked: bool, log: &str) -> Verdict {
    if worked {
        return Verdict::Plays(seconds_in(log));
    }
    if NO_CODEC.iter().any(|words| log.contains(words)) {
        Verdict::LacksCodec
    } else {
        Verdict::Unreadable
    }
}

fn check(program: &Path, source: &Source) -> Verdict {
    let mut args = input(source, 0.0, Some(CHECK_SECONDS));
    args.extend(output());
    args.extend(["-f", "null", "-"].map(OsString::from));
    let Ok(running) = Running::start(program, &args, Stdio::null(), Stdio::piped()) else {
        return Verdict::LacksCodec;
    };
    let log = running.child().stderr.take().map(|stderr| {
        std::thread::spawn(move || {
            let mut log = Vec::new();
            let mut stderr = stderr;
            let _ = stderr.by_ref().take(MAX_LOG).read_to_end(&mut log);
            let _ = io::copy(&mut stderr, &mut io::sink());
            String::from_utf8_lossy(&log).into_owned()
        })
    });
    let ended = running.end_by(Instant::now() + CHECK_TIME);
    drop(running);
    let log = log.and_then(|l| l.join().ok()).unwrap_or_default();
    verdict(matches!(ended, Ok(Some(status)) if status.success()), &log)
}

fn remember(program: Option<PathBuf>) {
    *PLAYS.lock().unwrap_or_else(|e| e.into_inner()) = program;
}

fn chosen() -> Option<PathBuf> {
    let known = PLAYS.lock().unwrap_or_else(|e| e.into_inner()).clone();
    known.or_else(|| installed().into_iter().next())
}

pub fn player(source: &Source) -> Player {
    player_among(installed(), source)
}

fn player_among(programs: Vec<PathBuf>, source: &Source) -> Player {
    if programs.is_empty() {
        return Player::Missing {
            install: install_here(),
        };
    }
    let mut lacks_codec = false;
    for program in programs {
        match check(&program, source) {
            Verdict::Plays(seconds) => {
                remember(Some(program));
                return Player::Ready { seconds };
            }
            Verdict::LacksCodec => lacks_codec = true,
            Verdict::Unreadable => {}
        }
    }
    if lacks_codec {
        Player::Incomplete {
            install: install_here(),
        }
    } else {
        Player::Broken
    }
}

#[cfg(test)]
mod tests;
