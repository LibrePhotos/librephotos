use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use percent_encoding::percent_decode_str;
use serde::Serialize;

use crate::texts::tr;

pub const CALLBACK_PATH: &str = "/sso";
pub const WAIT: Duration = Duration::from_secs(300);
const POLL: Duration = Duration::from_millis(100);
const READ_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_REQUEST_LINE: u64 = 16 * 1024;
const START_PATH: &str = "/api/auth/sso/mobile/start/";

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum SsoAnswer {
    Code { code: String },
    Refused { reason: String },
    Cancelled,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SsoFlow {
    pub flow: u64,
    pub redirect_uri: String,
}

struct Listening {
    flow: u64,
    listener: TcpListener,
}

#[derive(Default)]
pub struct Sso {
    turn: AtomicU64,
    current: Mutex<Option<Listening>>,
}

pub fn valid_state(state: &str) -> bool {
    (16..=128).contains(&state.len())
        && state
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}

pub fn start_allowed(base: &str, start: &str) -> bool {
    start
        .strip_prefix(base)
        .and_then(|rest| rest.strip_prefix(START_PATH))
        .is_some_and(|rest| {
            !rest.is_empty()
                && !rest.contains("..")
                && rest.bytes().all(|c| c.is_ascii_graphic() && c != b'#')
        })
}

fn query_param(query: &str, name: &str) -> Option<String> {
    query.split('&').find_map(|pair| {
        let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
        let key = percent_decode_str(&key.replace('+', " "))
            .decode_utf8()
            .ok()?
            .into_owned();
        if key != name {
            return None;
        }
        percent_decode_str(&value.replace('+', " "))
            .decode_utf8()
            .ok()
            .map(|v| v.into_owned())
    })
}

fn same_secret(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |diff, (x, y)| diff | (x ^ y))
            == 0
}

pub fn answer_of(target: &str, state: &str) -> Option<SsoAnswer> {
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let sent = query_param(query, "state");
    if path != CALLBACK_PATH || !sent.is_some_and(|sent| same_secret(&sent, state)) {
        return None;
    }
    if let Some(reason) = query_param(query, "sso_error").filter(|r| !r.is_empty()) {
        return Some(SsoAnswer::Refused { reason });
    }
    Some(match query_param(query, "code").filter(|c| !c.is_empty()) {
        Some(code) => SsoAnswer::Code { code },
        None => SsoAnswer::Refused {
            reason: "not_authenticated".into(),
        },
    })
}

fn page(title: &str, text: &str) -> String {
    let lang = crate::texts::language().code();
    let body = format!(
        "<!doctype html><html lang=\"{lang}\"><head><meta charset=\"utf-8\"><title>{title}</title>\
         <style>body{{font:16px system-ui,sans-serif;margin:15vh auto;max-width:28rem;text-align:center;color:#222}}</style>\
         </head><body><h1>{title}</h1><p>{text}</p></body></html>"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\
         Cache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

fn read_target(stream: &TcpStream) -> Option<String> {
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(READ_TIMEOUT)).ok()?;
    let mut reader = BufReader::new(std::io::Read::take(stream, MAX_REQUEST_LINE));
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    skip_headers(&mut reader);
    let mut parts = line.split_whitespace();
    (parts.next()? == "GET").then_some(())?;
    parts.next().map(str::to_owned)
}

fn skip_headers(reader: &mut impl BufRead) {
    let mut header = String::new();
    while reader.read_line(&mut header).is_ok_and(|read| read > 0) && !header.trim_end().is_empty()
    {
        header.clear();
    }
}

fn respond(mut stream: &TcpStream, answer: Option<&SsoAnswer>) {
    let reply = match answer {
        Some(SsoAnswer::Code { .. }) => page(
            tr("Signed in", "Angemeldet", "Connecté"),
            tr(
                "You can close this tab and go back to LibrePhotos Viewer.",
                "Du kannst diesen Tab schließen und zu LibrePhotos Viewer zurückkehren.",
                "Vous pouvez fermer cet onglet et revenir à LibrePhotos Viewer.",
            ),
        ),
        Some(_) => page(
            tr(
                "Sign-in didn't finish",
                "Die Anmeldung wurde nicht abgeschlossen",
                "La connexion n’a pas abouti",
            ),
            tr(
                "Go back to LibrePhotos Viewer to see why.",
                "Geh zurück zu LibrePhotos Viewer, um zu sehen, warum.",
                "Revenez à LibrePhotos Viewer pour en voir la raison.",
            ),
        ),
        None => "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into(),
    };
    let _ = stream.write_all(reply.as_bytes());
    let _ = stream.flush();
}

impl Sso {
    pub fn begin(&self) -> Result<SsoFlow, String> {
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .map_err(|e| format!("couldn't listen for the sign-in: {e}"))?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let mut current = self.current.lock().unwrap();
        let flow = self.turn.fetch_add(1, Ordering::SeqCst) + 1;
        *current = Some(Listening { flow, listener });
        Ok(SsoFlow {
            flow,
            redirect_uri: format!("http://127.0.0.1:{port}{CALLBACK_PATH}"),
        })
    }

    pub fn cancel(&self) {
        let mut current = self.current.lock().unwrap();
        self.turn.fetch_add(1, Ordering::SeqCst);
        *current = None;
    }

    fn end(&self, flow: u64) -> bool {
        let mut current = self.current.lock().unwrap();
        if !self.is_current(flow) {
            return false;
        }
        self.turn.fetch_add(1, Ordering::SeqCst);
        *current = None;
        true
    }

    pub fn is_current(&self, flow: u64) -> bool {
        self.turn.load(Ordering::SeqCst) == flow
    }

    pub fn wait(&self, flow: u64, state: &str, deadline: Instant) -> SsoAnswer {
        let listener = {
            let current = self.current.lock().unwrap();
            match current.as_ref().filter(|l| l.flow == flow) {
                Some(l) => match l
                    .listener
                    .try_clone()
                    .and_then(|c| c.set_nonblocking(true).map(|()| c))
                {
                    Ok(listener) => listener,
                    Err(_) => return SsoAnswer::Cancelled,
                },
                None => return SsoAnswer::Cancelled,
            }
        };
        loop {
            if !self.is_current(flow) {
                return SsoAnswer::Cancelled;
            }
            if Instant::now() >= deadline {
                self.end(flow);
                return SsoAnswer::Cancelled;
            }
            match listener.accept() {
                Ok((stream, _)) => {
                    let answer = read_target(&stream).and_then(|t| answer_of(&t, state));
                    respond(&stream, answer.as_ref());
                    let Some(answer) = answer else { continue };
                    return if self.end(flow) {
                        answer
                    } else {
                        SsoAnswer::Cancelled
                    };
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(POLL),
                Err(_) => std::thread::sleep(POLL),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    const STATE: &str = "state-0123456789abcdef";

    fn ask(redirect: &str, target: &str) -> String {
        let addr = redirect
            .strip_prefix("http://")
            .and_then(|r| r.strip_suffix(CALLBACK_PATH))
            .unwrap();
        let mut stream = TcpStream::connect(addr).unwrap();
        write!(stream, "GET {target} HTTP/1.1\r\nHost: {addr}\r\n\r\n").unwrap();
        let mut reply = String::new();
        stream.read_to_string(&mut reply).unwrap();
        reply
    }

    #[test]
    fn reads_the_answer_of_its_own_flow_only() {
        assert_eq!(
            answer_of(&format!("/sso?state={STATE}&code=abc.def-ghi"), STATE),
            Some(SsoAnswer::Code {
                code: "abc.def-ghi".into()
            })
        );
        assert_eq!(
            answer_of(
                &format!("/sso?code=x&state={STATE}&sso_error=signup_disabled"),
                STATE
            ),
            Some(SsoAnswer::Refused {
                reason: "signup_disabled".into()
            })
        );
        assert_eq!(
            answer_of(&format!("/sso?state={STATE}"), STATE),
            Some(SsoAnswer::Refused {
                reason: "not_authenticated".into()
            })
        );
        assert_eq!(
            answer_of("/sso?state=another-state-0123456&code=x", STATE),
            None
        );
        assert_eq!(answer_of("/sso?code=x", STATE), None);
        assert_eq!(
            answer_of(&format!("/favicon.ico?state={STATE}"), STATE),
            None
        );
    }

    #[test]
    fn starts_only_at_the_servers_sign_in_path() {
        let base = "http://h:8000";
        assert!(start_allowed(
            base,
            "http://h:8000/api/auth/sso/mobile/start/keycloak/?redirect_uri=http%3A%2F%2F127.0.0.1%3A5%2Fsso&code_challenge=x"
        ));
        assert!(!start_allowed(
            base,
            "http://h:8000/api/auth/sso/mobile/start/"
        ));
        assert!(!start_allowed(
            base,
            "http://h:80000/api/auth/sso/mobile/start/k/"
        ));
        assert!(!start_allowed(
            base,
            "http://evil/api/auth/sso/mobile/start/k/"
        ));
        assert!(!start_allowed(
            base,
            "http://h:8000/api/auth/sso/mobile/start/../../x"
        ));
        assert!(!start_allowed(
            base,
            "http://h:8000/api/auth/sso/mobile/start/k/ x"
        ));
        assert!(!start_allowed(base, "http://h:8000/admin/"));
        assert!(valid_state(STATE));
        assert!(!valid_state("short"));
        assert!(!valid_state("state with spaces 0123456"));
    }

    #[test]
    fn a_stray_request_is_refused_and_the_flows_answer_is_kept() {
        let sso = Sso::default();
        let flow = sso.begin().unwrap();
        std::thread::scope(|scope| {
            let waiting = scope
                .spawn(|| sso.wait(flow.flow, STATE, Instant::now() + Duration::from_secs(20)));
            let stray = ask(
                &flow.redirect_uri,
                "/sso?state=someone-else-0123456&code=forged",
            );
            assert!(stray.starts_with("HTTP/1.1 404"));
            let reply = ask(
                &flow.redirect_uri,
                &format!("/sso?state={STATE}&code=the-code"),
            );
            assert!(reply.starts_with("HTTP/1.1 200"));
            assert_eq!(
                waiting.join().unwrap(),
                SsoAnswer::Code {
                    code: "the-code".into()
                }
            );
        });
        assert!(!sso.is_current(flow.flow));
        assert!(
            TcpStream::connect(
                flow.redirect_uri
                    .strip_prefix("http://")
                    .unwrap()
                    .strip_suffix(CALLBACK_PATH)
                    .unwrap()
            )
            .is_err()
        );
    }

    #[test]
    fn a_request_whose_headers_come_later_is_answered_after_them() {
        let sso = Sso::default();
        let flow = sso.begin().unwrap();
        let addr = flow
            .redirect_uri
            .strip_prefix("http://")
            .and_then(|r| r.strip_suffix(CALLBACK_PATH))
            .unwrap()
            .to_owned();
        std::thread::scope(|scope| {
            let waiting = scope
                .spawn(|| sso.wait(flow.flow, STATE, Instant::now() + Duration::from_secs(20)));
            let mut stream = TcpStream::connect(&addr).unwrap();
            stream
                .write_all(format!("GET /sso?state={STATE}&code=the-code HTTP/1.1\r\n").as_bytes())
                .unwrap();
            std::thread::sleep(Duration::from_millis(300));
            stream
                .write_all(format!("Host: {addr}\r\nAccept: text/html\r\n\r\n").as_bytes())
                .unwrap();
            let mut reply = String::new();
            stream.read_to_string(&mut reply).unwrap();
            assert!(reply.starts_with("HTTP/1.1 200"));
            assert_eq!(
                waiting.join().unwrap(),
                SsoAnswer::Code {
                    code: "the-code".into()
                }
            );
        });
    }

    #[test]
    fn a_new_flow_or_a_cancel_ends_the_wait_of_the_former_one() {
        let owned = Sso::default();
        let sso = &owned;
        let first = sso.begin().unwrap();
        std::thread::scope(|scope| {
            let waiting = scope.spawn(move || {
                sso.wait(first.flow, STATE, Instant::now() + Duration::from_secs(20))
            });
            let second = sso.begin().unwrap();
            assert_eq!(waiting.join().unwrap(), SsoAnswer::Cancelled);
            assert!(sso.is_current(second.flow));
            let waiting = scope.spawn(move || {
                sso.wait(second.flow, STATE, Instant::now() + Duration::from_secs(20))
            });
            sso.cancel();
            assert_eq!(waiting.join().unwrap(), SsoAnswer::Cancelled);
        });
        assert_eq!(
            sso.wait(first.flow, STATE, Instant::now() + Duration::from_secs(1)),
            SsoAnswer::Cancelled
        );
    }

    #[test]
    fn the_wait_ends_at_its_deadline() {
        let sso = Sso::default();
        let flow = sso.begin().unwrap();
        assert_eq!(
            sso.wait(
                flow.flow,
                STATE,
                Instant::now() + Duration::from_millis(250)
            ),
            SsoAnswer::Cancelled
        );
    }
}
