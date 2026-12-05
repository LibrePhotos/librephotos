from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class DesktopApp:
    platform: str
    quit: Callable[[], None]
    is_closing: Callable[[], bool]
    opens_with: Callable[[], str]


@dataclass
class _Registry:
    app: DesktopApp | None = None


_registry = _Registry()


def register(app: DesktopApp | None) -> None:
    _registry.app = app


def current() -> DesktopApp | None:
    return _registry.app


def is_closing() -> bool:
    app = _registry.app
    return app is not None and app.is_closing()
