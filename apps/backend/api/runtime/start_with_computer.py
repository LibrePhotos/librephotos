from __future__ import annotations

from typing import TYPE_CHECKING

from constance import config as site_config

from api.models import Photo

if TYPE_CHECKING:
    from api.models import User
    from api.runtime.desktop_app import DesktopApp
    from librephotos.autostart import Autostart


def is_on(app: DesktopApp) -> bool | None:
    return None if app.autostart is None else app.autostart.is_on()


def should_ask(app: DesktopApp, user: User) -> bool:
    return (
        user.is_staff
        and is_on(app) is False
        and not site_config.START_WITH_COMPUTER_ASKED
        and user.date_joined < app.started_at
        and Photo.objects.owned_by(user).exists()
    )


def answer(autostart: Autostart, on: bool | None) -> None:
    try:
        if on is not None and autostart.is_on() != on:
            autostart.set(on)
    finally:
        site_config.START_WITH_COMPUTER_ASKED = True
