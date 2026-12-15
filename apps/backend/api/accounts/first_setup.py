from __future__ import annotations

from pathlib import Path
from typing import Literal, get_args

from constance import config as site_config
from django.conf import settings
from django.db import transaction

from api.accounts.signup_lock import hold_signups
from api.models import User
from librephotos import installation

SetupStep = Literal["library"]
SETUP_STEPS: tuple[SetupStep, ...] = get_args(SetupStep)
STEPS_BEFORE_1_8 = ("settings", "errors", "workers")
SETUP_DONE = ""

InstallationKind = Literal[
    "windows_installed", "windows_zip", "macos", "linux", "server"
]
INSTALLATION_KINDS: tuple[InstallationKind, ...] = get_args(InstallationKind)


def installation_kind() -> InstallationKind:
    if settings.INSTALL_TYPE == "macos":
        return "macos"
    if settings.INSTALL_TYPE == "linux":
        return "linux"
    if settings.INSTALL_TYPE != "windows":
        return "server"
    program = Path(settings.BASE_DIR).parent
    layout = installation.layout(program, installation.UninstallEntry())
    return "windows_installed" if layout == installation.INSTALLED else "windows_zip"


def begin_setup() -> None:
    site_config.FIRST_SETUP_STEP = SETUP_STEPS[0]


def _stored_step() -> SetupStep | None:
    stored = site_config.FIRST_SETUP_STEP
    if stored in STEPS_BEFORE_1_8:
        return "library"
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
        if current is not None and to is None:
            site_config.FIRST_SETUP_STEP = SETUP_DONE
            return None
        return current
