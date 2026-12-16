from __future__ import annotations

import errno
import ipaddress
import json
import logging
import os
import socket
import sys
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

DEFAULT_PORT = 8000
OTHER_PORTS = (*range(8020, 8040), *range(18020, 18040), *range(28020, 28040))
RECORD_NAME = "web-port.json"
OWN_ADDRESS = "127.0.0.1"
LOOPBACK_ADDRESSES = (OWN_ADDRESS, "::1")
ANSWER_TIMEOUT_SECONDS = 0.3
HIGHEST_PORT = 65535

type Address = tuple[str, int] | tuple[str, int, int, int] | tuple[int, bytes]

logger = logging.getLogger(__name__)


class NoFreePortError(Exception):
    pass


@dataclass
class Claim:
    port: int
    sockets: list[socket.socket]
    new_address: bool = False

    def duplicates(self) -> list[socket.socket]:
        return [held.dup() for held in self.sockets]

    def hold_own_address(self) -> bool:
        address = (OWN_ADDRESS, self.port)
        for held in self.sockets:
            share_port(held)
        if any(held.getsockname() == address for held in self.sockets):
            return True
        try:
            own = _listening_socket(
                socket.AF_INET, socket.SOCK_STREAM, 0, address, shared=True
            )
        except OSError as error:
            logger.warning("Somebody else has %s:%s: %s", *address, error)
            return False
        self.sockets.append(own)
        return True

    def close(self) -> None:
        for held in self.sockets:
            held.close()
        self.sockets = []


def own_url(port: int) -> str:
    return f"http://{OWN_ADDRESS}:{port}/"


def is_loopback(host: str) -> bool:
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def share_port(held: socket.socket) -> None:
    if sys.platform == "linux":
        held.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)


def _listening_socket(
    family: int, kind: int, proto: int, address: Address, shared: bool = False
) -> socket.socket:
    opened = socket.socket(family, kind, proto)
    try:
        if shared:
            share_port(opened)
        if sys.platform != "win32":
            opened.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if family == socket.AF_INET6:
            opened.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 1)
        opened.bind(address)
        opened.listen()
    except OSError:
        opened.close()
        raise
    return opened


def listen(host: str, port: int, shared: bool = False) -> list[socket.socket]:
    found = socket.getaddrinfo(
        host, port, type=socket.SOCK_STREAM, flags=socket.AI_PASSIVE
    )
    opened: list[socket.socket] = []
    missing: OSError | None = None
    for family, kind, proto, _, address in dict.fromkeys(found):
        try:
            opened.append(_listening_socket(family, kind, proto, address, shared))
        except OSError as error:
            if error.errno == errno.EADDRNOTAVAIL:
                missing = error
                continue
            for held in opened:
                held.close()
            raise
    if not opened:
        raise missing or OSError(errno.EADDRNOTAVAIL, f"no address for {host}")
    return opened


def something_answers(port: int) -> bool:
    for address in LOOPBACK_ADDRESSES:
        try:
            with socket.create_connection((address, port), ANSWER_TIMEOUT_SECONDS):
                return True
        except OSError:
            continue
    return False


def _take(host: str, port: int) -> list[socket.socket] | None:
    if something_answers(port):
        return None
    try:
        return listen(host, port)
    except OSError:
        return None


def record_path(data_dir: str) -> str:
    return os.path.join(data_dir, RECORD_NAME)


def remembered_port(data_dir: str) -> int | None:
    try:
        with open(record_path(data_dir), encoding="utf-8") as handle:
            record = json.load(handle)
    except OSError, ValueError:
        return None
    port = record.get("port") if isinstance(record, dict) else None
    if not isinstance(port, int) or isinstance(port, bool):
        return None
    return port if 0 < port <= HIGHEST_PORT and port != DEFAULT_PORT else None


def remember_port(data_dir: str, port: int) -> None:
    path = record_path(data_dir)
    partial = f"{path}.partial"
    try:
        with open(partial, "w", encoding="utf-8") as handle:
            json.dump({"port": port}, handle)
        os.replace(partial, path)
    except OSError as error:
        logger.warning("Could not remember port %s: %s", port, error)


def claim_given(host: str, port: int) -> Claim:
    return Claim(port, listen(host, port))


def claim_free(host: str, data_dir: str, others: Sequence[int] = OTHER_PORTS) -> Claim:
    remembered = remembered_port(data_dir)
    usual = _take(host, DEFAULT_PORT)
    if usual is not None:
        also = _take(host, remembered) if remembered is not None else None
        return Claim(DEFAULT_PORT, usual + (also or []))
    for port in _candidates(remembered, others):
        taken = _take(host, port)
        if taken is None:
            continue
        if port == remembered:
            return Claim(port, taken)
        remember_port(data_dir, port)
        return Claim(port, taken, new_address=True)
    raise NoFreePortError


def _candidates(remembered: int | None, others: Sequence[int]) -> Iterable[int]:
    if remembered is not None:
        yield remembered
    for port in others:
        if port != remembered:
            yield port
