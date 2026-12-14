"""The placeholder that answers on the server's port until the server does (#2310).

Before uvicorn starts, the Docker entrypoint and the Windows app back up and
migrate the database and start the services, which can take many minutes after
an update. Nothing listened on the port during all of that: the proxy answered
502, the single container and the Windows app "connection refused", and a
failed update looked exactly the same, forever. This server takes the port
for that time and says what is going on:

* ``/api/healthz`` (liveness): 200. The process answers, and a long migration
  is not mistaken for a hung container (the Kubernetes startup probe).
* ``/api/healthz/ready`` and every other ``/api/`` or ``/media/`` path: 503
  with ``{"status": "starting" | "updating" | "failed", "reason_code"?,
  "version"?}`` and ``Retry-After``. The web app's BackendStatusGate reads it.
* Any other path, only where the server also serves the web app (the single
  container and the Windows app): a 503 page with the same message that
  reloads into the app once the server is ready. Elsewhere the frontend
  container serves the web app, and the gate shows the message.

Only fixed values leave this server: the three statuses, the reason codes
``E001`` / ``E002`` / ``unknown`` and the release. The requests are anonymous,
so no exception text, path or database detail is ever part of an answer.

    python -m librephotos.startup_page serve --port 8001 --status-file F [--serve-frontend]
    python -m librephotos.startup_page set --status-file F updating
    python -m librephotos.startup_page set --status-file F failed --reason-from command_migrate.log

``serve`` reads the phase from the status file on every request; ``set``
writes it (atomically) and prints the reason code it stored.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import html
import json
import os
import re
import socket
import socketserver
import sys
import threading
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from librephotos import app_texts
from librephotos.app_texts import Text
from librephotos.env import env_str

STARTING = "starting"
UPDATING = "updating"
FAILED = "failed"
STATUSES = (STARTING, UPDATING, FAILED)
SETUP = "setup"
UNKNOWN = "unknown"
# The failures with a text of their own (api/checks.py); anything else is unknown.
KNOWN_REASON_CODES = ("E001", "E002")
DISK_FULL = "disk_full"
PORTS = "ports"
REASON_CODES = (*KNOWN_REASON_CODES, DISK_FULL, PORTS, UNKNOWN)
DISK_FULL_OUTPUT = (
    "not enough free disk space",
    "database or disk is full",
    "No space left on device",
)
RETRY_AFTER_SECONDS = 10
# A request body is read and dropped before the answer, so the client does not
# get a reset instead of the 503; beyond this the connection is just closed.
_MAX_DISCARDED_BODY = 1 << 20
_REQUEST_TIMEOUT_SECONDS = 10
# "?: (librephotos.E002) The database ..." in migrate's output.
_CHECK_ID = re.compile(r"\blibrephotos\.(E\d{3})\b")
_VERSION = re.compile(r"^[A-Za-z0-9._+-]{1,64}$")
_API_PREFIXES = ("/api/", "/media/")
_LIVENESS = "/api/healthz"
HTML = "text/html"


@dataclass(frozen=True)
class Icon:
    path: str
    content_type: str
    sizes: str


ICONS = (
    Icon("/favicon.ico", "image/x-icon", "32x32"),
    Icon("/icons/icon-192x192.png", "image/png", "192x192"),
)

Phase = dict[str, str]


def phase(status: str | None, reason_code: str | None = None) -> Phase:
    if status == SETUP:
        return {"status": STARTING, "step": SETUP}
    if status not in STATUSES:
        status = STARTING
    body = {"status": status}
    if status == FAILED:
        body["reason_code"] = reason_code if reason_code in REASON_CODES else UNKNOWN
    return body


def reason_code(lines: Iterable[str]) -> str:
    """The last of LibrePhotos' own check errors a failed command printed
    (librephotos.E001 / E002), or ``unknown``."""
    found = UNKNOWN
    for line in lines:
        for code in _CHECK_ID.findall(line):
            found = code if code in KNOWN_REASON_CODES else UNKNOWN
    return found


def app_reason_code(lines: Sequence[str]) -> str:
    found = reason_code(lines)
    if found != UNKNOWN:
        return found
    text = "\n".join(lines)
    return DISK_FULL if any(sign in text for sign in DISK_FULL_OUTPUT) else UNKNOWN


def reason_code_from_file(path: str) -> str:
    try:
        with open(path, encoding="utf-8", errors="replace") as handle:
            return reason_code(handle)
    except OSError:
        return UNKNOWN


def read_phase_file(path: str) -> Phase:
    """The phase in the status file; ``starting`` while it is missing or unreadable."""
    try:
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except OSError, ValueError:
        return phase(STARTING)
    if not isinstance(data, dict):
        return phase(STARTING)
    return phase(data.get("status"), data.get("reason_code"))


def write_phase_file(path: str, status: str, reason: str | None = None) -> Phase:
    """Replace the status file in one step, so a reader never sees half of it."""
    body = phase(status, reason)
    temporary = f"{path}.tmp"
    with open(temporary, "w", encoding="utf-8") as handle:
        json.dump(body, handle)
    os.replace(temporary, path)
    return body


class PhaseHolder:
    """The phase of a placeholder in the same process (the Windows app)."""

    def __init__(self) -> None:
        self._phase = phase(STARTING)

    def set(self, status: str, reason: str | None = None) -> None:
        # One reference swap: request threads see the old phase or the new one.
        self._phase = phase(status, reason)

    def __call__(self) -> Phase:
        return dict(self._phase)


def clean_version(version: str | None) -> str | None:
    """The release as the answer may carry it: a plain tag, or nothing."""
    if version and _VERSION.match(version):
        return version
    return None


# --------------------------------------------------------------------- page

DOCS = "https://docs.librephotos.com/docs/installation/upgrading"

GONE = "gone"

PageText = dict[str, str | Text]
SHARED_TEXTS: dict[str, PageText] = {
    UPDATING: {
        "title": Text("page.updating.title"),
        "text": Text("page.updating.text"),
        "tab": Text("page.updating.tab"),
    },
    STARTING: {
        "title": Text("page.starting.title"),
        "text": Text("page.starting.text"),
        "tab": Text("page.starting.tab"),
    },
    "E001": {
        "title": Text("page.E001.title"),
        "text": Text("page.E001.text"),
        "details": Text("page.E001.details"),
        "docs": f"{DOCS}#old-releases",
        "tab": Text("page.update_failed_tab"),
    },
    "E002": {
        "title": Text("page.E002.title"),
        "text": Text("page.E002.text"),
        "details": Text("page.E002.details"),
        "docs": f"{DOCS}#downgrade",
        "tab": Text("page.update_failed_tab"),
    },
    UNKNOWN: {
        "title": Text("page.unknown.title"),
        "text": Text("page.unknown.text"),
        "details": Text("page.unknown.details"),
        "docs": f"{DOCS}#updating-screen",
        "tab": Text("page.update_failed_tab"),
    },
}
SERVER_TEXTS: dict[str, PageText] = {
    **SHARED_TEXTS,
    GONE: {
        "title": Text("page.gone.title"),
        "text": Text("page.gone.text"),
        "tab": Text("page.gone.tab"),
    },
}

DOCS_PAGES = {
    "win32": "https://docs.librephotos.com/docs/installation/windows-standalone",
    "darwin": "https://docs.librephotos.com/docs/installation/macos",
    "linux": "https://docs.librephotos.com/docs/installation/linux",
}
USUAL_LOGS = {
    "win32": "%LOCALAPPDATA%\\LibrePhotos\\logs",
    "darwin": "~/Library/Application Support/LibrePhotos/logs",
    "linux": "~/.local/share/LibrePhotos/logs",
}
OPEN_AGAIN = Text("page.open_again")
PATIENCE = 24
APP_PATIENCE = 3


@dataclass(frozen=True)
class App:
    platform: str
    usual_logs: bool = True

    @property
    def docs_page(self) -> str:
        return DOCS_PAGES.get(self.platform, DOCS_PAGES["win32"])

    @property
    def help_page(self) -> str:
        return f"{self.docs_page}#if-it-does-not-start"

    @property
    def bin(self) -> Text:
        windows = self.platform == "win32"
        return Text("page.bin_windows" if windows else "page.bin_macos")

    @property
    def log_hint(self) -> Text:
        usual = USUAL_LOGS.get(self.platform) if self.usual_logs else None
        folder = (
            Text("page.log_usual").format(path=usual)
            if usual
            else Text("page.log_moved")
        )
        return Text("page.log_hint").format(folder=folder)


def _app_failure(app: App, title: Text, text: Text) -> PageText:
    return {
        "title": title,
        "text": text,
        "details": app.log_hint,
        "docs": app.help_page,
        "guide": Text("page.get_help"),
        "tab": Text("page.app_failed_tab"),
    }


def _app_texts(app: App) -> dict[str, PageText]:
    return {
        **SHARED_TEXTS,
        SETUP: {
            "title": Text("page.setup.title"),
            "text": Text("page.setup.text"),
            "tab": Text("page.setup.tab"),
        },
        UNKNOWN: _app_failure(
            app,
            Text("page.app_unknown.title"),
            Text("page.app_unknown.text").format(open_again=OPEN_AGAIN),
        ),
        DISK_FULL: _app_failure(
            app,
            Text("page.app_disk_full.title"),
            Text("page.app_disk_full.text").format(bin=app.bin, open_again=OPEN_AGAIN),
        ),
        PORTS: _app_failure(
            app, Text("page.app_ports.title"), Text("page.app_ports.text")
        ),
        GONE: {
            "title": Text("page.app_gone.title"),
            "text": Text("page.app_gone.text").format(open_again=OPEN_AGAIN),
            "details": app.log_hint,
            "docs": app.help_page,
            "guide": Text("page.get_help"),
            "tab": Text("page.app_gone.tab"),
        },
    }


def _page_language(app: App | None) -> str:
    return app_texts.ENGLISH if app is None else app_texts.language()


def page_texts(app: App | None) -> dict[str, dict[str, str]]:
    language = _page_language(app)
    states = SERVER_TEXTS if app is None else _app_texts(app)
    return {
        state: {
            name: text.in_language(language) if isinstance(text, Text) else text
            for name, text in texts.items()
        }
        for state, texts in states.items()
    }


def page_words(app: App | None) -> dict[str, str]:
    words = {
        "guide": Text("page.upgrade_guide"),
        "updating": Text("page.updating_for").format(time="{time}"),
        "waiting": Text("page.waiting_for").format(time="{time}"),
        "soon": Text("page.under_a_minute"),
        "minutes": Text("page.minutes").format(count="{count}"),
    }
    language = _page_language(app)
    return {name: text.in_language(language) for name, text in words.items()}


def _texts_key(current: Phase) -> str:
    if current["status"] == FAILED:
        return current["reason_code"]
    return current.get("step", current["status"])


# The LibrePhotos logo (three stacked diamonds, apps/frontend/public/logo.png)
# drawn in the text colour, so it works in dark mode too.
_LOGO = (
    '<svg class="logo" viewBox="0 0 1300 1300" aria-hidden="true" fill="none" '
    'stroke="currentColor" stroke-width="31">'
    '<path d="M648 55 1148 553 648 1050 148 553Z"/>'
    '<path d="M648 148 1148 648 648 1145 148 648Z"/>'
    '<path d="M648 243 1148 743 648 1240 148 743Z"/></svg>'
)

_STYLE = """
:root{color-scheme:light dark;--bg:#f8f9fa;--text:#1a1b1e;--dim:#868e96;--blue:#228be6;
--orange:#f76707;--red:#fa5252;--line:#dee2e6}
@media (prefers-color-scheme:dark){:root{--bg:#1f1f1f;--text:#c9c9c9;--dim:#909296;
--blue:#4dabf7;--orange:#ff922b;--red:#ff8787;--line:#424242}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 -apple-system,
BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:520px;margin:0 auto;padding:80px 16px 32px;text-align:center}
.brand{display:flex;gap:8px;align-items:center;justify-content:center;font-weight:700;
font-size:18px}
.logo{width:48px;height:48px}
.icon{width:80px;height:80px;margin:24px auto 8px;border-radius:50%;display:grid;
place-items:center;color:var(--blue);background:color-mix(in srgb,currentColor 12%,transparent)}
.spin{width:36px;height:36px;border:4px solid currentColor;border-right-color:transparent;
border-radius:50%;animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation:none}}
.mark{font-size:40px;font-weight:700;line-height:1}
body[data-state=stopped] .icon{color:var(--orange)}
body[data-reason=unknown] .icon{color:var(--red)}
body[data-state=stopped] .spin,body[data-state=waiting] .mark{display:none}
h1{font-size:26px;line-height:1.3;margin:8px 0}
p{margin:8px 0}
.dim{color:var(--dim)}
.slow{border:1px solid var(--line);border-radius:4px;padding:8px 12px;text-align:left}
a.guide{display:inline-block;margin-top:8px;padding:8px 18px;border-radius:4px;
background:#1971c2;color:#fff;font-weight:600;text-decoration:none}
details{margin-top:16px;text-align:left;border-top:1px solid var(--line);padding-top:8px}
summary{cursor:pointer}
[hidden]{display:none!important}
"""

_SCRIPT = """
(function () {
  var TEXTS = JSON.parse(document.getElementById("texts").textContent);
  var WORDS = JSON.parse(document.getElementById("words").textContent);
  var body = document.body;
  var since = Date.now();
  var unanswered = 0;
  function key(s) {
    return s.status === "failed" ? (s.reason_code || "unknown") : (s.step || s.status);
  }
  function known(s) { return TEXTS[key(s)] ? key(s) : s.status === "failed" ? "unknown" : s.status; }
  function show(name, stopped) {
    var t = TEXTS[name];
    body.dataset.name = name;
    body.dataset.state = stopped ? "stopped" : "waiting";
    body.dataset.reason = stopped ? name : "";
    document.title = t.tab;
    document.getElementById("title").textContent = t.title;
    document.getElementById("text").textContent = t.text;
    document.getElementById("failure").hidden = !stopped || !t.docs;
    document.getElementById("waiting").hidden = stopped;
    if (t.docs) {
      document.getElementById("details").textContent = t.details;
      document.getElementById("code").textContent = name;
      document.getElementById("guide").textContent = t.guide || WORDS.guide;
      document.getElementById("guide").href = t.docs;
    }
    document.getElementById("main").setAttribute("role", stopped ? "alert" : "status");
  }
  function tick() {
    var minutes = Math.floor((Date.now() - since) / 60000);
    document.getElementById("slow").hidden = minutes < 15 || body.dataset.state === "stopped";
    var time = minutes < 1 ? WORDS.soon : WORDS.minutes.replace("{count}", minutes);
    document.getElementById("elapsed").textContent =
      WORDS[body.dataset.name === "updating" ? "updating" : "waiting"].replace("{time}", time);
  }
  function noAnswer() {
    unanswered += 1;
    if (unanswered >= Number(body.dataset.patience) && body.dataset.state === "waiting") {
      show("gone", true);
    }
  }
  function heard(response) {
    if (response.status === 502 || response.status === 504) { noAnswer(); return; }
    unanswered = 0;
    if (response.status !== 503) { window.location.reload(); return; }
    return response.json().then(function (s) {
      if (s && s.status && TEXTS[known(s)]) show(known(s), s.status === "failed");
    }, function () {});
  }
  function check() {
    var waited = new AbortController();
    var limit = window.setTimeout(function () { waited.abort(); }, 15000);
    var seen = document.hidden ? "hidden" : "visible";
    fetch("/api/healthz/ready/?page=" + seen,
      { cache: "no-store", credentials: "omit", signal: waited.signal })
      .then(heard, noAnswer)
      .then(function () {
        window.clearTimeout(limit);
        tick();
        window.setTimeout(check, 5000);
      });
  }
  tick();
  window.setTimeout(check, 5000);
})();
"""


def _csp_hash(source: str) -> str:
    digest = hashlib.sha256(source.encode("utf-8")).digest()
    return "'sha256-" + base64.b64encode(digest).decode("ascii") + "'"


# Nothing on the page comes from anywhere but this module: inline style and
# script are allowed by hash, everything else only from this origin.
CONTENT_SECURITY_POLICY = (
    "default-src 'none'; "
    f"style-src {_csp_hash(_STYLE)}; "
    f"script-src {_csp_hash(_SCRIPT)}; "
    "connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
)

_PAGE = """<!doctype html>
<html lang="{language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>{tab}</title>
{icons}<noscript><meta http-equiv="refresh" content="10"></noscript>
<style>{style}</style>
</head>
<body data-name="{name}" data-state="{state}" data-reason="{reason}" data-patience="{patience}">
<main id="main" role="{role}" aria-live="polite">
<div class="brand">{logo}<span>LibrePhotos</span></div>
<div class="icon" aria-hidden="true"><div class="spin"></div><div class="mark">!</div></div>
<h1 id="title">{title}</h1>
<p id="text" class="dim">{text}</p>
<div id="waiting"{waiting_hidden}>
<p id="slow" class="slow" hidden>{slow}</p>
<p id="elapsed" class="dim"></p>
</div>
<div id="failure"{failure_hidden}>
<a id="guide" class="guide" href="{docs}">{guide}</a>
<details><summary>{summary}</summary>
<p id="details">{details}</p>
<p>{reason_code} <code id="code">{code}</code></p>
</details>
</div>
</main>
<script type="application/json" id="texts">{texts}</script>
<script type="application/json" id="words">{words}</script>
<script>{script}</script>
</body>
</html>
"""


def _json_block(value: object) -> str:
    return json.dumps(value).replace("</", "<\\/")


def read_icons(folders: Iterable[str]) -> dict[str, bytes]:
    for folder in folders:
        found = {}
        for icon in ICONS:
            try:
                with open(os.path.join(folder, *icon.path.split("/")), "rb") as handle:
                    found[icon.path] = handle.read()
            except OSError:
                continue
        if found:
            return found
    return {}


def _icon_links(icons: Collection[str]) -> str:
    return "".join(
        f'<link rel="icon" type="{icon.content_type}" sizes="{icon.sizes}" '
        f'href="{icon.path}">\n'
        for icon in ICONS
        if icon.path in icons
    )


def render_page(
    current: Phase, app: App | None = None, icons: Collection[str] = ()
) -> str:
    failed = current["status"] == FAILED
    all_texts = page_texts(app)
    words = page_words(app)
    language = _page_language(app)
    name = _texts_key(current)
    if name not in all_texts:
        name = UNKNOWN if failed else current["status"]
    texts = all_texts[name]
    code = name if failed else ""
    summary = Text("page.server_details" if app is None else "page.app_details")
    values = {
        "language": language.replace("_", "-"),
        "tab": texts["tab"],
        "name": name,
        "state": "stopped" if failed else "waiting",
        "reason": code,
        "patience": str(PATIENCE if app is None else APP_PATIENCE),
        "guide": texts.get("guide", words["guide"]),
        "summary": summary.in_language(language),
        "role": "alert" if failed else "status",
        "title": texts["title"],
        "text": texts["text"],
        "slow": Text("page.slow").in_language(language),
        "docs": texts.get("docs", DOCS),
        "details": texts.get("details", ""),
        "reason_code": Text("page.reason_code").in_language(language),
        "code": code,
    }
    escaped = {name: html.escape(value) for name, value in values.items()}
    return _PAGE.format(
        **escaped,
        waiting_hidden=" hidden" if failed else "",
        failure_hidden="" if failed else " hidden",
        logo=_LOGO,
        icons=_icon_links(icons),
        style=_STYLE,
        script=_SCRIPT,
        texts=_json_block(all_texts),
        words=_json_block(words),
    )


# ----------------------------------------------------------------- answers


@dataclass(frozen=True)
class Answer:
    status: int
    content_type: str
    body: bytes
    headers: dict[str, str] = field(default_factory=dict)


_NO_STORE = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}


def _json(status: int, body: dict[str, object], headers: dict[str, str]) -> Answer:
    return Answer(
        status,
        "application/json",
        json.dumps(body).encode("utf-8"),
        {**_NO_STORE, **headers},
    )


def _is_api(path: str) -> bool:
    return path in ("/api", "/media") or path.startswith(_API_PREFIXES)


@dataclass(frozen=True)
class PageOptions:
    serve_frontend: bool = False
    version: str | None = None
    app: App | None = None
    on_failure_read: Callable[[], None] | None = None
    on_page_asked: Callable[[], None] | None = None
    icons: Mapping[str, bytes] = field(default_factory=dict)


def answer(path: str, current: Phase, options: PageOptions) -> Answer:
    if path.rstrip("/") == _LIVENESS:
        health: dict[str, object] = {"status": "ok", "starting": True}
        if current["status"] == FAILED:
            health["failed"] = True
        return _json(200, health, {})
    retry = {"Retry-After": str(RETRY_AFTER_SECONDS)}
    if options.serve_frontend and path in options.icons:
        kind = next(icon.content_type for icon in ICONS if icon.path == path)
        return Answer(200, kind, bytes(options.icons[path]), dict(_NO_STORE))
    if options.serve_frontend and not _is_api(path):
        page = render_page(current, options.app, options.icons).encode("utf-8")
        headers = {
            **_NO_STORE,
            **retry,
            "Content-Security-Policy": CONTENT_SECURITY_POLICY,
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
        }
        return Answer(503, f"{HTML}; charset=utf-8", page, headers)
    body: dict[str, object] = dict(current)
    version = clean_version(options.version)
    if version:
        body["version"] = version
    return _json(503, body, retry)


# ------------------------------------------------------------------ server


class StartupPage(ThreadingHTTPServer):
    """The placeholder server. ``current_phase`` is asked on every request."""

    daemon_threads = True
    # On Windows SO_REUSEADDR would let it share a port another program holds
    # (as api.runtime.ports.bind_error explains); elsewhere it lets the server
    # bind right after the placeholder closed, past connections in TIME_WAIT.
    allow_reuse_address = sys.platform != "win32"

    def __init__(
        self,
        address: tuple[str, int] | socket.socket,
        current_phase: Callable[[], Phase],
        options: PageOptions | None = None,
    ) -> None:
        self.current_phase = current_phase
        self.options = options or PageOptions()
        if isinstance(address, socket.socket):
            self._serve_on(address)
            return
        self.address_family = _address_family(*address)
        super().__init__(address, _Handler)

    def _serve_on(self, listening: socket.socket) -> None:
        name = listening.getsockname()
        self.address_family = listening.family
        super().__init__((name[0], name[1]), _Handler, bind_and_activate=False)
        self.socket.close()
        self.socket = listening
        self._name_server()

    def server_bind(self) -> None:
        # HTTPServer's own also looks up the host's FQDN, which can hang on a
        # reverse DNS lookup for seconds; nothing here uses the name.
        socketserver.TCPServer.server_bind(self)
        self._name_server()

    def _name_server(self) -> None:
        host, port = self.server_address[:2]
        self.server_name = str(host)
        self.server_port = int(port)

    def stop(self) -> None:
        """Stop answering and free the port."""
        self.shutdown()
        self.server_close()


def _address_family(host: str, port: int) -> socket.AddressFamily:
    try:
        return socket.getaddrinfo(
            host, port, type=socket.SOCK_STREAM, flags=socket.AI_PASSIVE
        )[0][0]
    except OSError:
        # Binding then fails and says why.
        return socket.AF_INET


class _Handler(BaseHTTPRequestHandler):
    server: StartupPage
    timeout = _REQUEST_TIMEOUT_SECONDS

    def version_string(self) -> str:
        return "LibrePhotos"

    def log_message(self, format: str, *args: object) -> None:
        # The healthchecks ask every few seconds; their lines would bury the
        # migration's output in docker logs.
        return

    def do_GET(self) -> None:
        self._answer(send_body=True)

    def do_HEAD(self) -> None:
        self._answer(send_body=False)

    # A login attempt or an upload gets the same 503 as a read.
    def do_POST(self) -> None:
        self._other_method()

    def do_PUT(self) -> None:
        self._other_method()

    def do_PATCH(self) -> None:
        self._other_method()

    def do_DELETE(self) -> None:
        self._other_method()

    def do_OPTIONS(self) -> None:
        self._other_method()

    def _other_method(self) -> None:
        self._discard_body()
        self._answer(send_body=True)

    def _discard_body(self) -> None:
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if 0 < length <= _MAX_DISCARDED_BODY:
            self.rfile.read(length)

    def _answer(self, send_body: bool) -> None:
        server = self.server
        asked = urlsplit(self.path)
        current = server.current_phase()
        result = answer(asked.path or "/", current, server.options)
        self.send_response(result.status)
        self.send_header("Content-Type", result.content_type)
        self.send_header("Content-Length", str(len(result.body)))
        for name, value in result.headers.items():
            self.send_header(name, value)
        self.end_headers()
        if send_body:
            self.wfile.write(result.body)
        from_page = "page=" in asked.query or result.content_type.startswith(HTML)
        if from_page and server.options.on_page_asked is not None:
            server.options.on_page_asked()
        read = current["status"] == FAILED and "page=visible" in asked.query
        if read and server.options.on_failure_read is not None:
            self.wfile.flush()
            server.options.on_failure_read()


def serve_in_thread(
    address: tuple[str, int] | socket.socket,
    current_phase: Callable[[], Phase],
    options: PageOptions | None = None,
) -> StartupPage:
    server = StartupPage(address, current_phase, options)
    threading.Thread(
        target=server.serve_forever,
        kwargs={"poll_interval": 0.2},
        name="startup-page",
        daemon=True,
    ).start()
    return server


# --------------------------------------------------------------------- CLI


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m librephotos.startup_page",
        description="Answer on the server's port while LibrePhotos starts.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    serve = sub.add_parser("serve", help="answer until stopped")
    serve.add_argument("--host", default="0.0.0.0")
    serve.add_argument("--port", type=int, required=True)
    serve.add_argument("--status-file", required=True)
    serve.add_argument(
        "--serve-frontend",
        action="store_true",
        help="answer pages outside /api/ with the HTML page",
    )

    update = sub.add_parser("set", help="write the phase; prints the reason code")
    update.add_argument("--status-file", required=True)
    update.add_argument("status", choices=STATUSES)
    update.add_argument(
        "--reason-from",
        metavar="LOG",
        help="for failed: the failed command's output, searched for librephotos.E0xx",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    if args.command == "set":
        reason = reason_code_from_file(args.reason_from) if args.reason_from else None
        written = write_phase_file(args.status_file, args.status, reason)
        sys.stdout.write(written.get("reason_code", "") + "\n")
        return
    status_file = args.status_file
    server = StartupPage(
        (args.host, args.port),
        lambda: read_phase_file(status_file),
        PageOptions(args.serve_frontend, env_str("IMAGE_TAG")),
    )
    with server:
        server.serve_forever()


if __name__ == "__main__":
    main()
