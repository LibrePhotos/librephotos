"""Catching errors with the Sentry SDK and keeping them here instead of sending them.

``start_capture`` (called by ``ApiConfig.ready()`` in the web server, the
django-q cluster and every management command) sets the SDK up with
``ErrorReportTransport``, which never talks to a server itself: it hands each
error event to the background thread (``background``), which scrubs and saves
it (``store``) and sends it on only when the site setting says so (``send``).
The SDK runs without performance tracing, sessions, breadcrumbs, local
variables or request bodies, so an error event is all it ever produces.

The web app's errors come in through ``ingest_browser_envelope`` and take the
same way from the scrubber on.
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from collections.abc import Callable, Mapping
from urllib.parse import urlsplit

import sentry_sdk
from django.db import OperationalError as DatabaseOperationalError
from sentry_sdk.envelope import Envelope
from sentry_sdk.integrations.atexit import AtexitIntegration
from sentry_sdk.integrations.dedupe import DedupeIntegration
from sentry_sdk.integrations.django import DjangoIntegration
from sentry_sdk.integrations.excepthook import ExcepthookIntegration
from sentry_sdk.integrations.logging import LoggingIntegration, ignore_logger
from sentry_sdk.integrations.threading import ThreadingIntegration
from sentry_sdk.transport import Transport
from sentry_sdk.types import Event, Hint

from api.error_reports import background
from api.error_reports.scrub import (
    SOURCE_BROWSER,
    SOURCE_SERVER,
    Json,
    release,
)
from api.error_reports.send import share_new_report
from api.error_reports.store import save_event
from api.models import ErrorReport

# Events one process saves a minute at most; an error in a loop must not fill
# the database or the queue.
MAX_EVENTS_PER_MINUTE = 20
# Error events one browser envelope may carry.
MAX_BROWSER_EVENTS = 5
# Where the web app's bundle lives (Vite's build.assetsDir).
WEB_APP_SCRIPTS = "/assets/"

# Loggers whose records are never reported: this package's own (a failure
# to save a report must not become a report) and noise.
IGNORED_LOGGERS = (
    "api.error_reports",
    "api.error_reports.*",
    "django.security.DisallowedHost",
)


class _RateLimit:
    """At most ``limit`` events a minute, per process."""

    def __init__(self, limit: int) -> None:
        self.limit = limit
        self.window = 0.0
        self.count = 0
        self.lock = threading.Lock()

    def allow(self) -> bool:
        with self.lock:
            now = time.monotonic()
            if now - self.window >= 60:
                self.window, self.count = now, 0
            self.count += 1
            return self.count <= self.limit


_rate_limit = _RateLimit(MAX_EVENTS_PER_MINUTE)

PROACTOR_CONNECTION_LOST = (
    "Exception in callback _ProactorBasePipeTransport._call_connection_lost"
)


def _client_disconnect(hint: Hint) -> bool:
    record = hint.get("log_record")
    exc_info = hint.get("exc_info")
    return (
        isinstance(record, logging.LogRecord)
        and record.name == "asyncio"
        and record.getMessage().startswith(PROACTOR_CONNECTION_LOST)
        and exc_info is not None
        and isinstance(exc_info[1], OSError)
    )


CONNECTING = "get_new_connection"


def _raised_while_connecting(error: BaseException) -> bool:
    frame = error.__traceback__
    while frame is not None:
        if frame.tb_frame.f_code.co_name == CONNECTING:
            return True
        frame = frame.tb_next
    return False


def _database_unreachable(hint: Hint) -> bool:
    exc_info = hint.get("exc_info")
    error: BaseException | None = exc_info[1] if exc_info else None
    seen: set[int] = set()
    while error is not None and id(error) not in seen:
        seen.add(id(error))
        if isinstance(error, DatabaseOperationalError) and _raised_while_connecting(
            error
        ):
            return True
        error = error.__cause__
    return False


SERVER_LOGGER = "uvicorn.error"
GRACEFUL_SHUTDOWN_EXCEEDED = (
    "Cancel %s running task(s), timeout graceful shutdown exceeded"
)


def _cut_off_by_shutdown(hint: Hint) -> bool:
    record = hint.get("log_record")
    if not isinstance(record, logging.LogRecord) or record.name != SERVER_LOGGER:
        return False
    if record.msg == GRACEFUL_SHUTDOWN_EXCEEDED:
        return True
    exc_info = hint.get("exc_info")
    return exc_info is not None and isinstance(exc_info[1], asyncio.CancelledError)


def _drop_noise(event: Event, hint: Hint) -> Event | None:
    if (
        _client_disconnect(hint)
        or _database_unreachable(hint)
        or _cut_off_by_shutdown(hint)
    ):
        return None
    return event


def _events(envelope: Envelope) -> list[dict[str, Json]]:
    """The error events in ``envelope``, as plain JSON; nothing else is kept."""
    events: list[dict[str, Json]] = []
    for item in envelope.items:
        if item.type != "event":
            continue
        event = json.loads(item.get_bytes())
        if isinstance(event, dict):
            events.append(event)
    return events


def record(event: dict[str, Json], source: str) -> tuple[ErrorReport, bool]:
    """Save ``event`` and, when the site setting says so, send a new report."""
    report, created = save_event(event, source)
    if created:
        share_new_report(report.id)
    return report, created


def _record_later(event: dict[str, Json]) -> Callable[[], None]:
    def job() -> None:
        record(event, SOURCE_SERVER)

    return job


class ErrorReportTransport(Transport):
    """The SDK's way out, which leads into the ``ErrorReport`` table."""

    def capture_envelope(self, envelope: Envelope) -> None:
        for event in _events(envelope):
            if _rate_limit.allow():
                background.run_in_background(_record_later(event))

    def flush(self, timeout: float, callback: object = None) -> None:
        background.flush(timeout)


def start_capture() -> None:
    """Capture this process's errors into the saved error reports."""
    sentry_sdk.init(
        transport=ErrorReportTransport(),
        release=release(),
        environment="production",
        # The host name would name the server; scrub_event drops it as well.
        server_name="",
        send_default_pii=False,
        include_local_variables=False,
        max_request_body_size="never",
        max_breadcrumbs=0,
        send_client_reports=False,
        auto_session_tracking=False,
        before_send=_drop_noise,
        default_integrations=False,
        auto_enabling_integrations=False,
        integrations=[
            AtexitIntegration(),
            DedupeIntegration(),
            ExcepthookIntegration(),
            ThreadingIntegration(),
            LoggingIntegration(level=None, event_level=logging.ERROR),
            DjangoIntegration(
                transaction_style="url",
                middleware_spans=False,
                signals_spans=False,
                cache_spans=False,
            ),
        ],
    )
    for name in IGNORED_LOGGERS:
        ignore_logger(name)


class InvalidEnvelopeError(ValueError):
    """The web app sent something that is not a Sentry envelope."""


def _frame_files(event: Mapping[str, Json]) -> list[str]:
    """The script URL of every frame of the event's stacks that names one."""
    exception = event.get("exception")
    values = exception.get("values") if isinstance(exception, dict) else None
    files: list[str] = []
    for value in values if isinstance(values, list) else []:
        stack = value.get("stacktrace") if isinstance(value, dict) else None
        frames = stack.get("frames") if isinstance(stack, dict) else None
        for frame in frames if isinstance(frames, list) else []:
            name = frame.get("filename") if isinstance(frame, dict) else None
            if isinstance(name, str) and name:
                files.append(name)
    return files


def _is_web_app_script(url: str) -> bool:
    path = urlsplit(url).path
    return WEB_APP_SCRIPTS in path and path.endswith((".js", ".mjs"))


def raised_in_web_app(event: Mapping[str, Json]) -> bool:
    """Whether the web app's own code was on the stack, as far as it shows.

    A browser extension or an in-app browser runs its own scripts in the page
    (``window.ethereum.selectedAddress = undefined`` from a wallet), and the
    SDK reports what they throw; their frames point at the page itself or at
    the extension, never at the bundle. An error without a stack is kept.
    """
    files = _frame_files(event)
    return not files or any(_is_web_app_script(file) for file in files)


def ingest_browser_envelope(raw: bytes) -> list[ErrorReport]:
    """Save the web app's error events; new ones are sent when sharing is on.

    Saved at once, so the answer says what was kept; sending runs on the
    background thread, so a slow reporting server never holds the request.
    """
    try:
        events = _events(Envelope.deserialize(raw))
    except (ValueError, TypeError, AttributeError) as error:
        raise InvalidEnvelopeError("Not a Sentry envelope.") from error
    reports: list[ErrorReport] = []
    own = [event for event in events if raised_in_web_app(event)]
    for event in own[:MAX_BROWSER_EVENTS]:
        report, created = save_event(event, SOURCE_BROWSER)
        reports.append(report)
        if created:
            report_id = report.id
            background.run_in_background(lambda: share_new_report(report_id))
    return reports
