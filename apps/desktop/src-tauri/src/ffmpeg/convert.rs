use std::collections::HashMap;
use std::ffi::OsString;
use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpStream};
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use super::{Running, Source, chosen, input, output, remember};

const PIECE: usize = 64 * 1024;
const AHEAD: u64 = 4 * 1024 * 1024;
const LAST_WORK: Duration = Duration::from_secs(10);

#[derive(Debug, Default)]
struct Asked {
    upto: u64,
    over: bool,
}

#[derive(Debug, Default)]
struct Turn {
    asked: Mutex<Asked>,
    changed: Condvar,
}

impl Turn {
    fn asked(&self) -> MutexGuard<'_, Asked> {
        self.asked.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn more(&self, played: u64) {
        let mut asked = self.asked();
        asked.upto = asked.upto.max(played.saturating_add(AHEAD));
        self.changed.notify_all();
    }

    fn end(&self) {
        self.asked().over = true;
        self.changed.notify_all();
    }

    fn wait_to_send(&self, sent: u64) -> bool {
        let asked = self
            .changed
            .wait_while(self.asked(), |a| !a.over && sent >= a.upto)
            .unwrap_or_else(|e| e.into_inner());
        !asked.over
    }
}

#[derive(Debug, Default)]
pub struct Turns(Mutex<HashMap<String, Arc<Turn>>>);

impl Turns {
    fn map(&self) -> MutexGuard<'_, HashMap<String, Arc<Turn>>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn begin(&self, name: &str) -> Arc<Turn> {
        let turn = Arc::new(Turn::default());
        turn.more(0);
        if let Some(before) = self.map().insert(name.to_owned(), turn.clone()) {
            before.end();
        }
        turn
    }

    pub fn more(&self, name: &str, played: u64) {
        if let Some(turn) = self.map().get(name) {
            turn.more(played);
        }
    }

    fn forget(&self, name: &str, turn: &Arc<Turn>) {
        let mut map = self.map();
        if map.get(name).is_some_and(|t| Arc::ptr_eq(t, turn)) {
            map.remove(name);
        }
    }
}

fn write_chunks(mut from: impl Read, to: &mut impl Write, turn: &Turn) -> io::Result<()> {
    let mut piece = vec![0; PIECE];
    let mut sent = 0;
    loop {
        if !turn.wait_to_send(sent) {
            return Err(io::ErrorKind::ConnectionAborted.into());
        }
        let read = from.read(&mut piece)?;
        if read == 0 {
            return Ok(());
        }
        write!(to, "{read:x}\r\n")?;
        to.write_all(&piece[..read])?;
        to.write_all(b"\r\n")?;
        sent += read as u64;
    }
}

pub(super) fn send(
    program: &Path,
    args: &[OsString],
    connection: &mut TcpStream,
    turns: &Turns,
    name: &str,
) -> io::Result<()> {
    let mut reader = connection.try_clone()?;
    reader.set_read_timeout(None)?;
    let running = Running::start(program, args, Stdio::piped(), Stdio::null())?;
    let stdout = running.child().stdout.take();
    let turn = turns.begin(name);
    let (watched, stop) = (turn.clone(), running.stopper());
    let watcher = std::thread::spawn(move || {
        let _ = io::copy(&mut reader, &mut io::sink());
        stop();
        watched.end();
    });
    let sent = connection
        .write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: video/webm\r\nTransfer-Encoding: chunked\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        )
        .and_then(|()| match stdout {
            Some(stdout) => write_chunks(stdout, connection, &turn),
            None => Err(io::Error::other("ffmpeg has no output")),
        })
        .and_then(|()| {
            let ended = running.end_by(Instant::now() + LAST_WORK)?;
            if ended.is_some_and(|status| status.success()) {
                connection.write_all(b"0\r\n\r\n")
            } else {
                Err(io::Error::other("ffmpeg stopped early"))
            }
        });
    drop(running);
    let _ = connection.shutdown(Shutdown::Both);
    let _ = watcher.join();
    turns.forget(name, &turn);
    sent
}

pub fn convert(
    source: &Source,
    from: f64,
    connection: &mut TcpStream,
    turns: &Turns,
    name: &str,
) -> io::Result<()> {
    let program = chosen().ok_or(io::ErrorKind::NotFound)?;
    let mut args = input(source, from, None);
    args.extend(output());
    args.extend(
        [
            "-f",
            "webm",
            "-live",
            "1",
            "-cluster_time_limit",
            "500",
            "pipe:1",
        ]
        .map(OsString::from),
    );
    send(&program, &args, connection, turns, name).inspect_err(|e| {
        if e.kind() == io::ErrorKind::NotFound {
            remember(None);
        }
    })
}
