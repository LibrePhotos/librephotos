from __future__ import annotations

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal, Protocol

Reason = Literal[
    "new_password",
    "first_password",
    "email",
    "photos",
    "other_devices",
    "ask_each_time",
    "stop_asking",
]
Confirmation = Literal["confirmed", "cancelled", "unavailable", "busy"]

PAUSE_SECONDS = 15 * 60


class Presence:
    def __init__(self, clock: Callable[[], float] = time.time) -> None:
        self._clock = clock
        self._seen: dict[str, float] = {}
        self._proved: set[str] = set()
        self._lock = threading.Lock()

    def _is_here(self, session: str) -> bool:
        seen = self._seen.get(session)
        return seen is not None and 0 <= self._clock() - seen < PAUSE_SECONDS

    def begin(self, session: str) -> None:
        with self._lock:
            self._seen = {
                each: seen for each, seen in self._seen.items() if self._is_here(each)
            }
            self._seen[session] = self._clock()

    def goes_on(self, session: str) -> bool:
        with self._lock:
            if not self._is_here(session):
                return False
            self._seen[session] = self._clock()
            return True

    def prove(self, key: str) -> None:
        with self._lock:
            self._proved = {key}

    def take_proof(self, key: str) -> bool:
        with self._lock:
            proved = key in self._proved
            self._proved = set()
            return proved


class Keys(Protocol):
    def is_good(self, key: str) -> bool: ...
    def redeem(self, key: str) -> bool: ...


class OtherDevices(Protocol):
    port: int

    @property
    def is_open(self) -> bool: ...
    def open(self) -> None: ...
    def close(self) -> None: ...


@dataclass(frozen=True)
class OwnComputer:
    keys: Keys | None
    other_devices: OtherDevices | None
    open_window: Callable[[], bool]
    open_password_window: Callable[[str], bool]
    confirm_owner: Callable[[Reason], Confirmation]
    home_address: Callable[[], str | None]
    presence: Presence = field(default_factory=Presence)
    lock: threading.Lock = field(default_factory=threading.Lock)

    @property
    def is_closed_to_others(self) -> bool:
        return self.other_devices is not None and not self.other_devices.is_open


@dataclass
class _Registry:
    own: OwnComputer | None = None


_registry = _Registry()


def register(own: OwnComputer | None) -> None:
    _registry.own = own


def current() -> OwnComputer | None:
    return _registry.own
