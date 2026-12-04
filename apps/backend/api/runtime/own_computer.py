from __future__ import annotations

import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal, Protocol

Confirmation = Literal["confirmed", "cancelled", "unavailable"]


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
    confirm_owner: Callable[[str], Confirmation]
    home_address: Callable[[], str | None]
    prompt: threading.Lock = field(default_factory=threading.Lock)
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
