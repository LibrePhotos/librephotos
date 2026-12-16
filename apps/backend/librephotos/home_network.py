from __future__ import annotations

import ipaddress
import logging
import socket
import threading
import time
from collections.abc import Callable
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

from librephotos import web_port

if TYPE_CHECKING:
    import uvicorn

EVERY_ADDRESS = "0.0.0.0"
OUTSIDE = ("192.0.2.1", 9)
START_TIMEOUT_SECONDS = 15.0
STOP_TIMEOUT_SECONDS = 15.0
CLOSING_PATIENCE_SECONDS = 5
POLL_SECONDS = 0.05

logger = logging.getLogger(__name__)


def make_server() -> uvicorn.Server:
    import uvicorn

    return uvicorn.Server(
        uvicorn.Config(
            "librephotos.asgi:application",
            lifespan="off",
            log_config=None,
            timeout_graceful_shutdown=CLOSING_PATIENCE_SECONDS,
        )
    )


def home_address() -> str | None:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(OUTSIDE)
            address = str(probe.getsockname()[0])
        except OSError:
            return None
    return None if ipaddress.ip_address(address).is_loopback else address


def address_for_others(url: str) -> str | None:
    own = urlsplit(url)
    host = own.hostname or ""
    if web_port.is_loopback(host):
        found = home_address()
        return None if found is None else f"http://{found}:{own.port}"
    return url.rstrip("/")


class HomeNetwork:
    def __init__(
        self,
        port: int,
        host: str = EVERY_ADDRESS,
        server: Callable[[], uvicorn.Server] = make_server,
    ) -> None:
        self.port = port
        self._host = host
        self._make_server = server
        self._server: uvicorn.Server | None = None
        self._thread: threading.Thread | None = None
        self._stopped = False
        self._lock = threading.Lock()

    @property
    def is_open(self) -> bool:
        server = self._server
        return server is not None and server.started and not server.should_exit

    def open(self) -> None:
        with self._lock:
            if self._stopped or self.is_open:
                return
            sockets = web_port.listen(self._host, self.port, shared=True)
            server = self._make_server()
            thread = threading.Thread(
                target=server.run, args=(sockets,), name="home-network", daemon=True
            )
            self._server, self._thread = server, thread
            thread.start()
            deadline = time.monotonic() + START_TIMEOUT_SECONDS
            while not server.started:
                if not thread.is_alive() or time.monotonic() >= deadline:
                    self._close()
                    raise OSError("The address for other devices did not open")
                time.sleep(POLL_SECONDS)
        logger.info("Other devices can connect on port %s", self.port)

    def close(self) -> None:
        with self._lock:
            self._close()

    def stop(self) -> None:
        with self._lock:
            self._stopped = True
            self._close()

    def _close(self) -> None:
        server, thread = self._server, self._thread
        self._server = self._thread = None
        if server is None or thread is None:
            return
        server.should_exit = True
        thread.join(STOP_TIMEOUT_SECONDS)
