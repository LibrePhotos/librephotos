from __future__ import annotations

import logging
import sys
import threading
import time
from collections.abc import Callable
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from api.runtime.own_computer import Confirmation

POLL_SECONDS = 0.1
PATIENCE_SECONDS = 5 * 60.0

logger = logging.getLogger(__name__)


class OwnerCheck:
    def __init__(self, is_ending: Callable[[], bool]) -> None:
        self._is_ending = is_ending
        self._asking: threading.Thread | None = None
        self._lock = threading.Lock()

    def confirm(self, reason: str) -> Confirmation:
        answers: list[Confirmation] = []
        asking = self._start(lambda: answers.append(_ask_safely(reason)))
        if asking is None:
            return "busy"
        deadline = time.monotonic() + PATIENCE_SECONDS
        while asking.is_alive():
            if self._is_ending() or time.monotonic() >= deadline:
                _give_up()
                return "cancelled"
            asking.join(POLL_SECONDS)
        return answers[0]

    def _start(self, ask: Callable[[], None]) -> threading.Thread | None:
        with self._lock:
            if self._asking is not None and self._asking.is_alive():
                return None
            self._asking = threading.Thread(target=ask, name="owner-check", daemon=True)
            self._asking.start()
            return self._asking


def _ask_safely(reason: str) -> Confirmation:
    try:
        return _ask(reason)
    except Exception:
        logger.exception("The computer could not ask who is using it")
        return "unavailable"


def _give_up() -> None:
    if sys.platform == "win32":
        from librephotos import windows_prompts

        windows_prompts.give_window_back()


def _ask(reason: str) -> Confirmation:
    if sys.platform == "win32":
        from librephotos import windows_owner, windows_prompts

        return windows_owner.confirm(windows_prompts.Prompts(), reason)
    if sys.platform == "darwin":
        from librephotos import macos_owner

        return macos_owner.confirm(reason)
    return "unavailable"
