from __future__ import annotations

from typing import Literal, get_args

from constance import config as site_config
from django.db import transaction

from api.accounts.signup_lock import hold_signups
from api.models import User

SetupStep = Literal["settings", "errors", "library", "workers"]
SETUP_STEPS: tuple[SetupStep, ...] = get_args(SetupStep)
SETUP_DONE = ""


def begin_setup() -> None:
    site_config.FIRST_SETUP_STEP = SETUP_STEPS[0]


def _stored_step() -> SetupStep | None:
    stored = site_config.FIRST_SETUP_STEP
    return next((step for step in SETUP_STEPS if step == stored), None)


def _is_first_admin(user: User) -> bool:
    first = User.objects.filter(is_superuser=True).order_by("pk").first()
    return first is not None and first.pk == user.pk


def pending_setup_step(user: User) -> SetupStep | None:
    step = _stored_step()
    return step if step is not None and _is_first_admin(user) else None


def advance_setup(user: User, to: SetupStep | None) -> SetupStep | None:
    with transaction.atomic():
        hold_signups()
        current = pending_setup_step(user)
        if current is None:
            return None
        if to is None:
            site_config.FIRST_SETUP_STEP = SETUP_DONE
            return None
        if SETUP_STEPS.index(to) <= SETUP_STEPS.index(current):
            return current
        site_config.FIRST_SETUP_STEP = to
        return to
