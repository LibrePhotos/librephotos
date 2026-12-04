from __future__ import annotations

import logging
import sys
import threading
from collections.abc import Callable
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from api.runtime.own_computer import Confirmation

POLL_SECONDS = 0.1

logger = logging.getLogger(__name__)


def confirm_owner(reason: str, is_ending: Callable[[], bool]) -> Confirmation:
    answers: list[Confirmation] = []

    def ask() -> None:
        try:
            answers.append(_ask(reason))
        except Exception:
            logger.exception("The computer could not ask who is using it")
            answers.append("unavailable")

    asking = threading.Thread(target=ask, name="owner-check", daemon=True)
    asking.start()
    while asking.is_alive():
        if is_ending():
            return "cancelled"
        asking.join(POLL_SECONDS)
    return answers[0]


def _ask(reason: str) -> Confirmation:
    if sys.platform == "win32":
        from librephotos import windows_owner, windows_prompts

        return windows_owner.confirm(windows_prompts.Prompts(), reason)
    if sys.platform == "darwin":
        from librephotos import macos_owner

        return macos_owner.confirm(reason)
    return "unavailable"
