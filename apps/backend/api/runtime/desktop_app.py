from __future__ import annotations

import datetime
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from librephotos.autostart import Autostart


@dataclass(frozen=True)
class DesktopApp:
    platform: str
    quit: Callable[[], None]
    is_closing: Callable[[], bool]
    opens_with: Callable[[], str]
    started_at: datetime.datetime
    show_files: Callable[[Sequence[str]], None]
    autostart: Autostart | None = None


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
