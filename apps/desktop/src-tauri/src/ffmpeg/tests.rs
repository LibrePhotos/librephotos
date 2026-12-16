use std::io::Write;
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::time::Instant;

use super::*;

const SOON: Duration = Duration::from_secs(10);

fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("lpview-ffmpeg-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn script(dir: &Path, name: &str, body: &str) -> PathBuf {
    let path = dir.join(name);
    let written_by_another_process = std::process::Command::new("/bin/sh")
        .args(["-c", r#"printf '%s' "$1" > "$2" && chmod 755 "$2""#, "sh"])
        .arg(format!("#!/bin/sh\n{body}\n"))
        .arg(&path)
        .status()
        .unwrap();
    assert!(written_by_another_process.success());
    path
}

fn alive(pid: u32) -> bool {
    std::fs::read_to_string(format!("/proc/{pid}/stat"))
        .ok()
        .and_then(|stat| stat.rsplit(')').next()?.trim().chars().next())
        .is_some_and(|state| state != 'Z' && state != 'X')
}

fn gone_soon(pid: u32) -> bool {
    let deadline = Instant::now() + SOON;
    while alive(pid) {
        if Instant::now() > deadline {
            return false;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    true
}

fn connected() -> (TcpStream, TcpStream) {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let page = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    page.set_read_timeout(Some(SOON)).unwrap();
    (listener.accept().unwrap().0, page)
}

fn line(page: &mut TcpStream) -> String {
    let mut line = Vec::new();
    let mut byte = [0];
    while page.read_exact(&mut byte).is_ok() && byte[0] != b'\n' {
        line.push(byte[0]);
    }
    String::from_utf8(line).unwrap().trim().to_owned()
}

fn skip_head(page: &mut TcpStream) -> String {
    let first = line(page);
    while !line(page).is_empty() {}
    first
}

fn chunk(page: &mut TcpStream) -> Option<Vec<u8>> {
    let size = usize::from_str_radix(&line(page), 16).ok()?;
    let mut bytes = vec![0; size];
    page.read_exact(&mut bytes).ok()?;
    line(page);
    Some(bytes)
}

fn pid_in(page: &mut TcpStream) -> u32 {
    let bytes = chunk(page).unwrap();
    let digits = bytes.split(|b| *b == b'\n').next().unwrap();
    std::str::from_utf8(digits).unwrap().parse().unwrap()
}

fn movie(dir: &Path, name: &str) -> PathBuf {
    let path = dir.join(name);
    let made = std::process::Command::new("ffmpeg")
        .args([
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=320x240:r=30:d=3",
        ])
        .args([
            "-f",
            "lavfi",
            "-i",
            "sine=440:d=3",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
        ])
        .args(["-pix_fmt", "yuv420p", "-f", "mp4"])
        .arg(format!("file:{}", path.display()))
        .status()
        .expect("these tests need ffmpeg");
    assert!(made.success());
    path
}

#[test]
fn every_distribution_gets_its_own_command() {
    let apt = Some("sudo apt install ffmpeg");
    assert_eq!(install_command("ID=debian\n", false), apt);
    assert_eq!(
        install_command("NAME=\"Ubuntu\"\nID=ubuntu\nID_LIKE=debian\n", false),
        apt
    );
    assert_eq!(
        install_command("ID=linuxmint\nID_LIKE=\"ubuntu debian\"\n", false),
        apt
    );
    let fedora = install_command("ID=fedora\nVERSION_ID=45\n", false).unwrap();
    assert!(fedora.contains("rpmfusion") && fedora.ends_with("ffmpeg libheif-freeworld"));
    assert_eq!(
        install_command("ID=fedora\nVARIANT_ID=silverblue\n", true),
        None
    );
    let suse = install_command(
        "ID=\"opensuse-tumbleweed\"\nID_LIKE=\"opensuse suse\"\n",
        false,
    );
    assert!(suse.unwrap().contains("opi codecs"));
    let arch = Some("sudo pacman -S ffmpeg");
    assert_eq!(install_command("ID=arch\n", false), arch);
    assert_eq!(install_command("ID=manjaro\nID_LIKE=arch\n", false), arch);
    assert_eq!(
        install_command("ID=rocky\nID_LIKE=\"rhel centos fedora\"\n", false),
        None
    );
    assert_eq!(install_command("", false), None);
}

#[test]
fn a_path_is_never_an_option_or_an_address() {
    for name in [
        "/v/-i.mp4",
        "/v/concat:a|b.mp4",
        "/v/http:__h.mp4",
        "/v/%d.mp4",
    ] {
        let args = input(&Source::File(name.into()), 1.5, None);
        assert_eq!(
            args.last().unwrap(),
            &OsString::from(format!("file:{name}"))
        );
        assert!(
            args.windows(2)
                .any(|w| w == ["-protocol_whitelist", "file"])
        );
        assert!(args.windows(2).any(|w| w == ["-ss", "1.500"]));
    }
    let args = input(
        &Source::Server("http://127.0.0.1:1/t/video?".into()),
        0.0,
        None,
    );
    assert!(
        args.windows(2)
            .any(|w| w == ["-protocol_whitelist", "http,tcp"])
    );
    assert!(!args.contains(&OsString::from("-ss")));
}

#[test]
fn a_missing_codec_is_told_from_a_damaged_file() {
    let fedora = "  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668)\n[vist#0:0/hevc @ 0x61] Decoding requested, but no decoder found for: hevc\nError opening output file -.";
    assert_eq!(verdict(false, fedora), Verdict::LacksCodec);
    let suse = "[vist#0:0/hevc @ 0x57] Decoding was requested, but this build of ffmpeg does not include a \"hevc\" decoder";
    assert_eq!(verdict(false, suse), Verdict::LacksCodec);
    let older = "Decoder (codec hevc) not found for input stream #0:0";
    assert_eq!(verdict(false, older), Verdict::LacksCodec);
    let cut = "[in#0 @ 0x60] moov atom not found\nError opening input: Invalid data found when processing input\n    encoder         : Lavf";
    assert_eq!(verdict(false, cut), Verdict::Unreadable);
    let good = "  Duration: 01:02:03.50, start: 0.000000, bitrate: 1 kb/s";
    assert_eq!(verdict(true, good), Verdict::Plays(Some(3723.5)));
    assert_eq!(
        verdict(true, "  Duration: N/A, start: 0"),
        Verdict::Plays(None)
    );
}

#[test]
fn the_first_ffmpeg_that_plays_the_video_is_taken() {
    let dir = folder("choice");
    let video = Source::File(dir.join("a.mp4"));
    let lacking = script(
        &dir,
        "lacking",
        "echo 'no decoder found for: hevc' >&2; exit 1",
    );
    let damaged = script(&dir, "damaged", "echo 'moov atom not found' >&2; exit 1");
    let full = script(&dir, "full", "echo '  Duration: 00:00:07.00,' >&2");
    let install = install_here();
    assert_eq!(player_among(vec![], &video), Player::Missing { install });
    assert_eq!(player_among(vec![damaged.clone()], &video), Player::Broken);
    assert_eq!(
        player_among(vec![lacking.clone(), damaged], &video),
        Player::Incomplete { install }
    );
    assert_eq!(
        player_among(vec![lacking, full], &video),
        Player::Ready { seconds: Some(7.0) }
    );
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn only_programs_that_run_are_found() {
    let dir = folder("path");
    for name in ["plain", "good"] {
        std::fs::create_dir(dir.join(name)).unwrap();
    }
    std::fs::write(dir.join("plain/ffmpeg"), b"").unwrap();
    let good = script(&dir.join("good"), "ffmpeg", "exit 0");
    let path = std::env::join_paths([dir.join("plain"), dir.join("good"), ".".into()]).unwrap();
    assert_eq!(programs(Some(&path))[0], good.canonicalize().unwrap());
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn ffmpeg_ends_when_the_page_goes_away() {
    let dir = folder("closes");
    for body in ["echo $$; exec sleep 600", "echo $$; exec cat /dev/zero"] {
        let program = script(&dir, "endless", body);
        let (mut connection, mut page) = connected();
        let sender = std::thread::spawn(move || {
            let turns = Turns::default();
            convert::send(&program, &[], &mut connection, &turns, "a").is_err()
        });
        assert!(skip_head(&mut page).starts_with("HTTP/1.1 200 "));
        let pid = pid_in(&mut page);
        assert!(alive(pid));
        drop(page);
        assert!(gone_soon(pid), "{body}");
        assert!(sender.join().unwrap());
    }
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn ffmpeg_ends_with_the_thread_that_started_it() {
    let pid = std::thread::spawn(|| {
        let args = ["600".into()];
        let running = Running::start(Path::new("/bin/sleep"), &args, Stdio::null(), Stdio::null());
        let running = running.unwrap();
        let pid = running.child().id();
        assert!(alive(pid));
        std::mem::forget(running);
        pid
    })
    .join()
    .unwrap();
    assert!(gone_soon(pid));
}

#[test]
fn ffmpeg_waits_until_the_page_has_played_on() {
    let dir = folder("waits");
    let program = script(&dir, "endless", "exec cat /dev/zero");
    let turns = std::sync::Arc::new(Turns::default());
    let (mut connection, mut page) = connected();
    let theirs = turns.clone();
    let sender = std::thread::spawn(move || {
        convert::send(&program, &[], &mut connection, &theirs, "film").is_err()
    });
    skip_head(&mut page);
    page.set_read_timeout(Some(Duration::from_millis(700)))
        .unwrap();
    let mut until_it_waits = || {
        std::iter::from_fn(|| chunk(&mut page))
            .map(|c| c.len() as u64)
            .sum::<u64>()
    };
    let first = until_it_waits();
    assert!((1 << 22..5 << 20).contains(&first), "{first}");
    turns.more("another", 1 << 30);
    assert_eq!(until_it_waits(), 0);
    turns.more("film", first);
    let second = until_it_waits();
    assert!((3 << 20..5 << 20).contains(&second), "{second}");
    drop(page);
    assert!(sender.join().unwrap());
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn a_video_is_converted_from_any_point_to_its_end() {
    let dir = folder("converts");
    let odd_name = movie(&dir, "-i concat:a|b 100%.mp4");
    let source = Source::File(odd_name);
    let Player::Ready { seconds } = player(&source) else {
        panic!("the installed ffmpeg can't play H.264");
    };
    assert!((seconds.unwrap() - 3.0).abs() < 0.2);
    let length = |from: f64| {
        let (mut connection, mut page) = connected();
        let source = source.clone();
        let sender = std::thread::spawn(move || {
            convert(&source, from, &mut connection, &Turns::default(), "a")
        });
        skip_head(&mut page);
        let mut webm = Vec::new();
        while let Some(bytes) = chunk(&mut page).filter(|c| !c.is_empty()) {
            webm.extend(bytes);
        }
        sender.join().unwrap().unwrap();
        assert_eq!(webm[..4], [0x1a, 0x45, 0xdf, 0xa3]);
        let file = dir.join("out.webm");
        std::fs::File::create(&file)
            .unwrap()
            .write_all(&webm)
            .unwrap();
        let log = std::process::Command::new("ffmpeg")
            .args([
                "-hide_banner",
                "-i",
                file.to_str().unwrap(),
                "-f",
                "null",
                "-",
            ])
            .output()
            .unwrap();
        let log = String::from_utf8_lossy(&log.stderr).into_owned();
        assert!(
            log.contains("Video: vp8") && log.contains("Audio: vorbis"),
            "{log}"
        );
        let time = log
            .rsplit("time=")
            .next()
            .unwrap()
            .split(' ')
            .next()
            .unwrap();
        seconds_in(&format!("Duration: {time},")).unwrap()
    };
    let (whole, rest) = (length(0.0), length(2.0));
    assert!((2.8..3.3).contains(&whole), "{whole}");
    assert!((0.8..1.3).contains(&rest), "{rest}");
    let cut = dir.join("cut.mp4");
    std::fs::write(&cut, b"\0\0\0\x18ftypmp42 nothing more").unwrap();
    assert_eq!(player(&Source::File(cut)), Player::Broken);
    std::fs::remove_dir_all(dir).unwrap();
}
