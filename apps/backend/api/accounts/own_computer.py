from __future__ import annotations

import logging
from typing import Literal

from allauth.socialaccount.models import SocialAccount
from constance import config as site_config
from django.conf import settings
from django.db import transaction
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.request import Request

from api.accounts.asking import asks_each_time
from api.accounts.sessions import save_user_fields, set_new_password
from api.accounts.signup_lock import hold_signups
from api.accounts.this_computer import from_this_computer
from api.accounts.window_reset import window_reset_tokens
from api.drf.exceptions import Conflict
from api.models import User
from api.runtime import own_computer
from api.runtime.own_computer import OtherDevices, OwnComputer, Reason

Entry = Literal["password", "window", "password_first"]
WindowAnswer = Literal["opened", "not_opened", "cancelled", "unavailable", "busy"]

REFUSALS = {
    "cancelled": ("You did not confirm that it is you.", "not_confirmed"),
    "unavailable": ("This computer cannot check that it is you.", "cannot_ask"),
    "busy": ("There is already a window that asks if it is you.", "already_asking"),
}

logger = logging.getLogger(__name__)


def _without_password() -> User | None:
    people = list(User.objects.filter(is_active=True).order_by("pk")[:2])
    if len(people) != 1 or not people[0].is_superuser:
        return None
    owner = people[0]
    if owner.has_usable_password():
        return None
    return None if SocialAccount.objects.filter(user=owner).exists() else owner


def _first_admin() -> User | None:
    return User.objects.filter(is_active=True, is_superuser=True).order_by("pk").first()


def program_here(request: Request) -> OwnComputer | None:
    if settings.DEMO_SITE or not from_this_computer(request):
        return None
    return own_computer.current()


def _takes_keys(own: OwnComputer | None) -> bool:
    return own is not None and own.keys is not None and own.is_closed_to_others


def entry(request: Request) -> Entry:
    own = program_here(request)
    if own is None:
        return "password"
    if _takes_keys(own) and _without_password() is not None:
        return "window"
    admin = _first_admin()
    if admin is None or admin.has_usable_password():
        return "password"
    if SocialAccount.objects.filter(user=admin).exists():
        return "password"
    return "password_first"


def may_go_without_password(request: Request, key: str) -> bool:
    own = program_here(request)
    if own is None or own.keys is None or not own.is_closed_to_others:
        return False
    return own.keys.is_good(key)


def asks(request: Request) -> bool:
    owner = _without_password() if program_here(request) is not None else None
    return owner is not None and asks_each_time(owner)


def owns_without_password(request: Request, user: User, reason: Reason) -> bool:
    own = program_here(request)
    if own is None or _without_password() != user:
        return False
    if asks_each_time(user):
        _require_owner(own, reason)
    return True


def _who_enters(own: OwnComputer) -> User | None:
    return _without_password() if own.is_closed_to_others else None


def enter(request: Request, key: str) -> User | None:
    own = program_here(request)
    if own is None or own.keys is None:
        return None
    with own.lock:
        owner = _who_enters(own)
        if owner is None or not own.keys.redeem(key):
            return None
    if not asks_each_time(owner) or own.presence.take_proof(key):
        return owner
    _require_owner(own, "photos")
    with own.lock:
        return owner if _who_enters(own) == owner else None


def ask_before_first_account(request: Request, key: str) -> None:
    own = program_here(request)
    if own is None:
        return
    _require_owner(own, "ask_each_time")
    own.presence.prove(key)


def ask_each_time(own: OwnComputer, user: User, session: str, wanted: bool) -> None:
    if _without_password() != user:
        raise Conflict("Your account has a password.", code="has_password")
    if wanted == asks_each_time(user):
        return
    _require_owner(own, "ask_each_time" if wanted else "stop_asking")
    own.presence.begin(session)
    site_config.ASK_EACH_TIME = wanted


def _require_owner(own: OwnComputer, reason: Reason) -> None:
    confirmation = own.confirm_owner(reason)
    if confirmation != "confirmed":
        message, code = REFUSALS[confirmation]
        raise Conflict(message, code=code)


def open_window(own: OwnComputer) -> WindowAnswer:
    return "opened" if own.open_window() else "not_opened"


def open_password_window(own: OwnComputer) -> WindowAnswer:
    if _first_admin() is None:
        return open_window(own)
    confirmation = own.confirm_owner("new_password")
    if confirmation != "confirmed":
        return confirmation
    admin = _first_admin()
    if admin is None:
        return "not_opened"
    uid = urlsafe_base64_encode(force_bytes(admin.pk))
    token = window_reset_tokens.make_token(admin)
    return "opened" if own.open_password_window(f"{uid}.{token}") else "not_opened"


def resets_in_window(request: Request, user: User, token: str) -> bool:
    return program_here(request) is not None and window_reset_tokens.check_token(
        user, token
    )


def refuse_second_account() -> None:
    if own_computer.current() is not None and _without_password() is not None:
        raise Conflict(
            "Choose a password for yourself before you create another account.",
            code="password_first",
        )


def _devices_of(own: OwnComputer) -> OtherDevices:
    if own.other_devices is None:
        raise Conflict(
            "LibrePhotos was started with an address of its own.", code="address_given"
        )
    return own.other_devices


def _refuse_without_password(user: User, password: str) -> None:
    if not user.has_usable_password() and not password:
        raise Conflict("Choose a password first.", code="password_first")


def let_others_in(own: OwnComputer, user: User, password: str) -> bool:
    devices = _devices_of(own)
    _refuse_without_password(user, password)
    if asks_each_time(user):
        _require_owner(own, "other_devices")
    with own.lock:
        with transaction.atomic():
            hold_signups()
            stored = User.objects.select_for_update().get(pk=user.pk)
            changed = False
            _refuse_without_password(stored, password)
            if not stored.has_usable_password():
                expected = stored.password
                changed = set_new_password(stored, password)
                save_user_fields(stored, ["password"], expected)
                user.password = stored.password
            site_config.OTHER_DEVICES = True
        if not _open(devices):
            site_config.OTHER_DEVICES = False
    return changed


def _open(devices: OtherDevices) -> bool:
    try:
        devices.open()
    except OSError as error:
        logger.warning("The address for other devices cannot be opened: %s", error)
        return False
    return True


def keep_to_this_computer(own: OwnComputer) -> None:
    devices = _devices_of(own)
    with own.lock:
        site_config.OTHER_DEVICES = False
        devices.close()


def reopen(own: OwnComputer) -> None:
    devices = own.other_devices
    if devices is None:
        return
    with own.lock:
        admin_with_password = any(
            admin.has_usable_password()
            for admin in User.objects.filter(is_active=True, is_superuser=True)
        )
        if not site_config.OTHER_DEVICES or not admin_with_password:
            return
        _open(devices)
