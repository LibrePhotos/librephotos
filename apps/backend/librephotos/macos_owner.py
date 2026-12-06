from __future__ import annotations

import logging
import threading
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from api.runtime.own_computer import Confirmation

ANSWER_SECONDS = 120.0

AUTHENTICATION_FAILED = -1
USER_CANCEL = -2
SYSTEM_CANCEL = -4
BIOMETRY_LOCKOUT = -8
APP_CANCEL = -9
REFUSED = (
    AUTHENTICATION_FAILED,
    USER_CANCEL,
    SYSTEM_CANCEL,
    BIOMETRY_LOCKOUT,
    APP_CANCEL,
)

logger = logging.getLogger(__name__)


def can_ask() -> bool:
    import LocalAuthentication

    context = LocalAuthentication.LAContext.alloc().init()
    possible, error = context.canEvaluatePolicy_error_(
        LocalAuthentication.LAPolicyDeviceOwnerAuthentication, None
    )
    if not possible:
        logger.info("This Mac cannot check who is using it: %s", error)
    return bool(possible)


def confirm(reason: str) -> Confirmation:
    import LocalAuthentication

    if not can_ask():
        return "unavailable"
    answers: list[Confirmation] = []
    answered = threading.Event()

    def reply(success: bool, error: object) -> None:
        answers.append(_meaning(success, error))
        answered.set()

    context = LocalAuthentication.LAContext.alloc().init()
    context.evaluatePolicy_localizedReason_reply_(
        LocalAuthentication.LAPolicyDeviceOwnerAuthentication, reason, reply
    )
    if answered.wait(ANSWER_SECONDS):
        return answers[0]
    context.invalidate()
    return "cancelled"


def _meaning(success: bool, error: object) -> Confirmation:
    if success:
        return "confirmed"
    code = getattr(error, "code", None)
    return "cancelled" if callable(code) and code() in REFUSED else "unavailable"
