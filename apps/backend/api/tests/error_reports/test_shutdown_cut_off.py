import logging
import socket
import threading
import time
from collections.abc import Iterator

import uvicorn
from a2wsgi.wsgi_typing import Environ, StartResponse
from django.test import TestCase, override_settings

from api.models.error_report import ErrorReport
from api.tests.error_reports.harness import capturing
from librephotos.asgi import Middleware

SERVER_LOGGER = "uvicorn.error"


def _endless_video(environ: Environ, start_response: StartResponse) -> Iterator[bytes]:
    start_response("200 OK", [("Content-Type", "video/mp4")])

    def chunks() -> Iterator[bytes]:
        while True:
            yield b"x" * 65536

    return chunks()


class _Kept(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.ERROR)
        self.records: list[logging.LogRecord] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(record)


def _stop_during_a_stalled_stream() -> tuple[list[logging.LogRecord], list[str]]:
    kept = _Kept()
    server_log = logging.getLogger(SERVER_LOGGER)
    server_log.addHandler(kept)
    warnings: list[str] = []
    cut_off_log = logging.getLogger("librephotos.asgi")

    class _Warnings(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            warnings.append(record.getMessage())

    warning_handler = _Warnings(logging.WARNING)
    cut_off_log.addHandler(warning_handler)
    levels = [(log, log.level) for log in (server_log, cut_off_log)]
    server_log.setLevel(logging.ERROR)
    cut_off_log.setLevel(logging.WARNING)
    config = uvicorn.Config(
        Middleware(_endless_video, workers=2),
        host="127.0.0.1",
        port=0,
        log_config=None,
        lifespan="off",
        timeout_graceful_shutdown=1,
    )
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        deadline = time.monotonic() + 10
        while not server.started and time.monotonic() < deadline:
            time.sleep(0.05)
        port = server.servers[0].sockets[0].getsockname()[1]
        with socket.create_connection(("127.0.0.1", port)) as viewer:
            viewer.sendall(b"GET /media/video/a HTTP/1.1\r\nHost: x\r\n\r\n")
            viewer.recv(1024)
            time.sleep(0.5)
            server.should_exit = True
            thread.join(15)
    finally:
        server_log.removeHandler(kept)
        cut_off_log.removeHandler(warning_handler)
        for log, level in levels:
            log.setLevel(level)
    return kept.records, warnings


@override_settings(SENTRY_DSN="")
class ShutdownCutOffTest(TestCase):
    records: list[logging.LogRecord]
    warnings: list[str]

    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        cls.records, cls.warnings = _stop_during_a_stalled_stream()

    def _reports(self, records: list[logging.LogRecord]) -> int:
        with capturing():
            for record in records:
                logging.getLogger(record.name).handle(record)
        return ErrorReport.objects.count()

    def test_uvicorn_cancels_a_stream_the_viewer_stopped_reading(self) -> None:
        self.assertEqual(
            [
                "Cancel %s running task(s), timeout graceful shutdown exceeded",
                "Exception in ASGI application\n",
            ],
            [record.msg for record in self.records],
        )

    def test_a_request_cut_off_by_shutdown_is_not_a_report(self) -> None:
        self.assertEqual(0, self._reports(self.records))

    def test_the_log_names_the_request_that_was_cut_off(self) -> None:
        self.assertEqual(
            ["GET /media/video/a was still answering when the server stopped"],
            self.warnings,
        )

    def test_another_error_of_the_server_is_still_a_report(self) -> None:
        try:
            raise ValueError("bug")
        except ValueError as error:
            record = logging.LogRecord(
                SERVER_LOGGER,
                logging.ERROR,
                __file__,
                1,
                "Exception in ASGI application\n",
                (),
                (type(error), error, error.__traceback__),
            )

        self.assertEqual(1, self._reports([record]))
