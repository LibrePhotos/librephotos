use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc;
use std::time::Duration;

use tauri::http::{Response, StatusCode};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{AppHandle, Manager, Wry};

use crate::formats::{FileKind, ext_of, kind_of_ext};
use crate::request::{self, Kind};
use crate::{commands, protocol, server};

const MAX_HEAD: u64 = 64 * 1024;
const MAX_OPEN: usize = 16;
const HEAD_TIMEOUT: Duration = Duration::from_secs(10);

static OPEN: AtomicUsize = AtomicUsize::new(0);

#[derive(Debug, PartialEq)]
struct Asked {
    path: String,
    query: String,
    range: Option<String>,
    only_head: bool,
}

fn secret() -> io::Result<String> {
    let mut bytes = [0u8; 16];
    std::fs::File::open("/dev/urandom")?.read_exact(&mut bytes)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn asked(head: impl BufRead, host: &str, secret: &str) -> Option<Asked> {
    let mut lines = head.lines().map_while(Result::ok);
    let first = lines.next()?;
    let mut words = first.split(' ');
    let only_head = match words.next()? {
        "GET" => false,
        "HEAD" => true,
        _ => return None,
    };
    let target = words.next()?;
    let (mut for_us, mut range) = (false, None);
    for line in lines.take_while(|l| !l.is_empty()) {
        let Some((name, value)) = line.split_once(':') else {
            continue;
        };
        match name.to_ascii_lowercase().as_str() {
            "host" => for_us = value.trim() == host,
            "range" => range = Some(value.trim().to_owned()),
            _ => {}
        }
    }
    let target = target.strip_prefix('/')?.strip_prefix(secret)?;
    let (path, query) = target.split_once('?')?;
    for_us.then(|| Asked {
        path: path.to_owned(),
        query: query.to_owned(),
        range,
        only_head,
    })
}

fn part(app: &AppHandle, asked: &Asked, range: String) -> Response<Vec<u8>> {
    if asked.path == "/remote" {
        let server = app
            .state::<std::sync::Arc<server::Server>>()
            .inner()
            .clone();
        let (tell, told) = mpsc::channel();
        commands::handle_remote(server, Some(&asked.query), Some(range), move |r| {
            let _ = tell.send(r);
        });
        return told
            .recv()
            .unwrap_or_else(|_| protocol::text(StatusCode::BAD_GATEWAY, "no answer"));
    }
    match request::parse(&asked.path, Some(&asked.query)) {
        Ok(r) if r.kind == Kind::Full && kind_of_ext(&ext_of(&r.path)) == Some(FileKind::Video) => {
            protocol::serve_range(&r.path, Some(&range))
        }
        _ => protocol::text(StatusCode::NOT_FOUND, "not a video"),
    }
}

fn header<'a>(r: &'a Response<Vec<u8>>, name: &str) -> Option<&'a str> {
    r.headers().get(name)?.to_str().ok()
}

fn span(r: &Response<Vec<u8>>) -> Option<(u64, u64)> {
    let (place, total) = header(r, "content-range")?
        .strip_prefix("bytes ")?
        .split_once('/')?;
    let start = place.split_once('-')?.0;
    Some((start.parse().ok()?, total.parse().ok()?))
}

fn last_asked(range: Option<&str>, total: u64) -> u64 {
    range
        .and_then(|r| r.strip_prefix("bytes=")?.split_once('-'))
        .filter(|(start, _)| !start.is_empty())
        .and_then(|(_, end)| end.trim().parse().ok())
        .map_or(total - 1, |end: u64| end.min(total - 1))
}

fn without_end(range: Option<&str>) -> String {
    let range = range.unwrap_or("bytes=0-");
    match range.split_once('-') {
        Some((from, _)) if from != "bytes=" => format!("{from}-"),
        _ => range.to_owned(),
    }
}

fn write_head(
    out: &mut impl Write,
    status: StatusCode,
    mime: &str,
    length: u64,
    content_range: Option<String>,
) -> io::Result<()> {
    write!(
        out,
        "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {length}\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nConnection: close\r\n"
    )?;
    if let Some(range) = content_range {
        write!(out, "Content-Range: {range}\r\n")?;
    }
    out.write_all(b"\r\n")
}

fn stream(
    out: &mut impl Write,
    range: Option<&str>,
    only_head: bool,
    part: impl Fn(String) -> Response<Vec<u8>>,
) -> io::Result<()> {
    let mut piece = part(without_end(range));
    let mime = header(&piece, "content-type")
        .unwrap_or("application/octet-stream")
        .to_owned();
    let Some((start, total)) = span(&piece).filter(|_| !piece.body().is_empty()) else {
        write_head(out, piece.status(), &mime, piece.body().len() as u64, None)?;
        return if only_head {
            Ok(())
        } else {
            out.write_all(piece.body())
        };
    };
    let last = last_asked(range, total).max(start);
    let (status, content_range) = match range {
        Some(_) => (
            StatusCode::PARTIAL_CONTENT,
            Some(format!("bytes {start}-{last}/{total}")),
        ),
        None => (StatusCode::OK, None),
    };
    write_head(out, status, &mime, last - start + 1, content_range)?;
    if only_head {
        return Ok(());
    }
    let mut at = start;
    loop {
        let wanted = piece.body().len().min((last - at + 1) as usize);
        out.write_all(&piece.body()[..wanted])?;
        at += wanted as u64;
        if at > last {
            return Ok(());
        }
        piece = part(format!("bytes={at}-"));
        if span(&piece) != Some((at, total)) || piece.body().is_empty() {
            return Err(io::Error::other("the video changed while it played"));
        }
    }
}

fn answer(app: &AppHandle, mut connection: TcpStream, host: &str, secret: &str) -> io::Result<()> {
    connection.set_read_timeout(Some(HEAD_TIMEOUT))?;
    let head = BufReader::new(connection.try_clone()?.take(MAX_HEAD));
    let Some(asked) = asked(head, host, secret) else {
        return write_head(
            &mut connection,
            StatusCode::NOT_FOUND,
            "text/plain",
            0,
            None,
        );
    };
    stream(
        &mut connection,
        asked.range.as_deref(),
        asked.only_head,
        |range| part(app, &asked, range),
    )
}

fn serve(app: AppHandle, listener: TcpListener, host: String, secret: String) {
    for connection in listener.incoming().flatten() {
        if OPEN.fetch_add(1, Ordering::SeqCst) >= MAX_OPEN {
            OPEN.fetch_sub(1, Ordering::SeqCst);
            continue;
        }
        let (app, host, secret) = (app.clone(), host.clone(), secret.clone());
        std::thread::spawn(move || {
            let _ = answer(&app, connection, &host, &secret);
            OPEN.fetch_sub(1, Ordering::SeqCst);
        });
    }
}

fn listen() -> io::Result<(TcpListener, String, String)> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    let host = listener.local_addr()?.to_string();
    Ok((listener, host, secret()?))
}

pub fn plugin() -> TauriPlugin<Wry> {
    let builder = Builder::new("video-stream");
    match listen() {
        Ok((listener, host, secret)) => builder
            .js_init_script(format!(
                "globalThis.lpVideoBase = \"http://{host}/{secret}\";"
            ))
            .setup(move |app, _api| {
                let app = app.clone();
                std::thread::spawn(move || serve(app, listener, host, secret));
                Ok(())
            })
            .build(),
        Err(e) => {
            eprintln!("videos can't be played: {e}");
            builder.build()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(len: usize, name: &str) -> std::path::PathBuf {
        let path =
            std::env::temp_dir().join(format!("lpview-stream-{}-{name}", std::process::id()));
        let bytes: Vec<u8> = (0..len).map(|i| (i % 251) as u8).collect();
        std::fs::write(&path, bytes).unwrap();
        path
    }

    fn played(path: &std::path::Path, range: Option<&str>, only_head: bool) -> (String, Vec<u8>) {
        let mut out = Vec::new();
        stream(&mut out, range, only_head, |r| {
            protocol::serve_range(path, Some(&r))
        })
        .unwrap();
        let end = out.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        let body = out.split_off(end + 4);
        (String::from_utf8(out).unwrap(), body)
    }

    #[test]
    fn a_video_longer_than_one_piece_arrives_whole() {
        let len = 20 * 1024 * 1024 + 7;
        let path = file(len, "long.mp4");
        let whole = std::fs::read(&path).unwrap();
        let (head, body) = played(&path, None, false);
        assert!(head.starts_with("HTTP/1.1 200 OK\r\n"), "{head}");
        assert!(head.contains(&format!("Content-Length: {len}\r\n")));
        assert!(head.contains("Content-Type: video/mp4\r\n"));
        assert!(body == whole);
        let (head, body) = played(&path, Some("bytes=5000000-"), false);
        assert!(head.starts_with("HTTP/1.1 206 "), "{head}");
        assert!(head.contains(&format!(
            "Content-Range: bytes 5000000-{}/{len}\r\n",
            len - 1
        )));
        assert!(body == whole[5_000_000..]);
        let (_, body) = played(&path, Some("bytes=10-19"), false);
        assert_eq!(body, whole[10..20]);
        let (_, body) = played(&path, Some("bytes=3-9000000"), false);
        assert!(body == whole[3..=9_000_000]);
        let (_, body) = played(&path, Some("bytes=9-3"), false);
        assert_eq!(body, whole[9..10]);
        let (_, body) = played(&path, Some("bytes=-100"), false);
        assert!(body == whole[len - 100..]);
        let (head, body) = played(&path, Some("bytes=0-"), true);
        assert!(head.contains(&format!("Content-Length: {len}\r\n")) && body.is_empty());
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn a_missing_or_empty_video_is_answered() {
        let (head, _) = played(std::path::Path::new("/nowhere/a.mp4"), None, false);
        assert!(head.starts_with("HTTP/1.1 404 "), "{head}");
        let path = file(0, "empty.mp4");
        let (head, body) = played(&path, None, false);
        assert!(
            head.starts_with("HTTP/1.1 416 ") && body.is_empty(),
            "{head}"
        );
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn a_video_that_shrinks_stops_the_answer() {
        let path = file(9 * 1024 * 1024, "shrinks.mp4");
        let mut out = Vec::new();
        let result = stream(&mut out, None, false, |r| {
            let piece = protocol::serve_range(&path, Some(&r));
            assert!(piece.body().len() <= 8 * 1024 * 1024);
            std::fs::write(&path, b"short").unwrap();
            piece
        });
        assert!(result.is_err());
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn only_the_app_is_answered() {
        let ask = |text: &str| asked(text.as_bytes(), "127.0.0.1:99", "s3cret");
        let good = "GET /s3cret/full?path=%2Fa.mp4 HTTP/1.1\r\nHost: 127.0.0.1:99\r\nRange: bytes=5-\r\n\r\n";
        assert_eq!(
            ask(good),
            Some(Asked {
                path: "/full".into(),
                query: "path=%2Fa.mp4".into(),
                range: Some("bytes=5-".into()),
                only_head: false,
            })
        );
        assert!(ask(&good.replace("GET", "HEAD")).unwrap().only_head);
        assert_eq!(ask(&good.replace("s3cret", "guess")), None);
        assert_eq!(
            ask(&good.replace("Host: 127.0.0.1:99", "Host: evil.test")),
            None
        );
        assert_eq!(ask(&good.replace("GET", "POST")), None);
        assert_eq!(ask(""), None);
    }

    #[test]
    fn every_start_has_its_own_secret() {
        let (a, b) = (secret().unwrap(), secret().unwrap());
        assert_eq!(a.len(), 32);
        assert_ne!(a, b);
    }
}
