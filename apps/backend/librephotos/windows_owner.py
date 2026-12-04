from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Protocol

if TYPE_CHECKING:
    from api.runtime.own_computer import Confirmation

AVAILABLE = 0

VERIFIED = 0
DEVICE_NOT_PRESENT = 1
NOT_CONFIGURED_FOR_USER = 2
DISABLED_BY_POLICY = 3
DEVICE_BUSY = 4
RETRIES_EXHAUSTED = 5
CANCELED = 6

WITHOUT_HELLO = (
    DEVICE_NOT_PRESENT,
    NOT_CONFIGURED_FOR_USER,
    DISABLED_BY_POLICY,
    DEVICE_BUSY,
)
REFUSED_BY_HELLO = (CANCELED, RETRIES_EXHAUSTED)

ERROR_SUCCESS = 0
ERROR_LOGON_FAILURE = 1326
ERROR_ACCOUNT_RESTRICTION = 1327
BLANK_PASSWORD_WORKS = (ERROR_SUCCESS, ERROR_ACCOUNT_RESTRICTION)

PASSWORD_ATTEMPTS = 3

logger = logging.getLogger(__name__)


class TypedPassword(Protocol):
    is_blank: bool

    def check(self) -> int: ...
    def wipe(self) -> None: ...


class Prompts(Protocol):
    def hello_availability(self) -> int: ...
    def ask_hello(self, message: str) -> int: ...
    def ask_password(self, message: str, last_error: int) -> TypedPassword | None: ...


def message_for(reason: str) -> str:
    return f"LibrePhotos: {reason}. Cancel this if you did not ask for it."


def confirm(prompts: Prompts, reason: str) -> Confirmation:
    message = message_for(reason)
    if prompts.hello_availability() == AVAILABLE:
        answer = prompts.ask_hello(message)
        if answer == VERIFIED:
            return "confirmed"
        if answer in REFUSED_BY_HELLO:
            return "cancelled"
        if answer not in WITHOUT_HELLO:
            return "unavailable"
    return _confirm_with_password(prompts, message)


def _confirm_with_password(prompts: Prompts, message: str) -> Confirmation:
    error = ERROR_SUCCESS
    for _ in range(PASSWORD_ATTEMPTS):
        typed = prompts.ask_password(message, error)
        if typed is None:
            return "cancelled"
        try:
            error = typed.check()
        finally:
            typed.wipe()
        if typed.is_blank and error in BLANK_PASSWORD_WORKS:
            logger.info("This Windows account has no password, so nothing was checked")
            return "unavailable"
        if error == ERROR_SUCCESS:
            return "confirmed"
    return "cancelled"
