from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
import threading
import time
from collections.abc import Callable
from urllib.parse import urlsplit

from librephotos import web_port

SECRET_NAME = "open.key"
SECRET_BYTES = 32
LIFETIME_SECONDS = 60 * 60
FRAGMENT = "open"

logger = logging.getLogger(__name__)


def secret_path(data_dir: str) -> str:
    return os.path.join(data_dir, SECRET_NAME)


def _sign(secret: bytes, text: str) -> str:
    return hmac.new(secret, text.encode("ascii"), hashlib.sha256).hexdigest()


def make_key(secret: bytes, now: float) -> str:
    text = f"{int(now) + LIFETIME_SECONDS}.{secrets.token_hex(16)}"
    return f"{text}.{_sign(secret, text)}"


def window_url(url: str, key: str | None) -> str:
    if key is None:
        return url
    port = urlsplit(url).port or web_port.DEFAULT_PORT
    return f"{web_port.own_url(port)}#{FRAGMENT}={key}"


def _write_secret(data_dir: str, secret: bytes) -> None:
    path = secret_path(data_dir)
    partial = f"{path}.partial"
    if os.path.lexists(partial):
        os.remove(partial)
    descriptor = os.open(
        partial,
        os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0),
        0o600,
    )
    with os.fdopen(descriptor, "wb") as handle:
        handle.write(secret)
    os.replace(partial, path)


def forget_secret(data_dir: str) -> None:
    try:
        os.remove(secret_path(data_dir))
    except FileNotFoundError:
        return
    except OSError as error:
        logger.warning("Could not remove an old key: %s", error)


def key_of_running_program(data_dir: str) -> str | None:
    try:
        with open(secret_path(data_dir), "rb") as handle:
            secret = handle.read()
    except OSError:
        return None
    return make_key(secret, time.time()) if len(secret) == SECRET_BYTES else None


class OpenKeys:
    def __init__(self, secret: bytes, clock: Callable[[], float] = time.time) -> None:
        self._secret = secret
        self._clock = clock
        self._used: dict[str, int] = {}
        self._lock = threading.Lock()

    @classmethod
    def begin(cls, data_dir: str) -> OpenKeys | None:
        secret = secrets.token_bytes(SECRET_BYTES)
        try:
            _write_secret(data_dir, secret)
        except OSError as error:
            logger.warning("Opening without a password is off: %s", error)
            return None
        return cls(secret)

    def issue(self) -> str:
        return make_key(self._secret, self._clock())

    def _expiry_of(self, key: str) -> int | None:
        text, _, signature = key.rpartition(".")
        if not key.isascii() or not hmac.compare_digest(
            _sign(self._secret, text), signature
        ):
            return None
        return int(text.partition(".")[0])

    def is_good(self, key: str) -> bool:
        expiry = self._expiry_of(key)
        with self._lock:
            return expiry is not None and self._still_good(key, expiry)

    def redeem(self, key: str) -> bool:
        expiry = self._expiry_of(key)
        with self._lock:
            if expiry is None or not self._still_good(key, expiry):
                return False
            now = self._clock()
            self._used = {
                used: until for used, until in self._used.items() if until > now
            }
            self._used[key] = expiry
            return True

    def _still_good(self, key: str, expiry: int) -> bool:
        return self._clock() < expiry and key not in self._used
