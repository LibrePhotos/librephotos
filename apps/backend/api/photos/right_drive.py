from __future__ import annotations

import os
import threading
import time
from typing import NamedTuple

from django.conf import settings

from api.models.photo import Photo
from api.models.user import User
from api.photos.library_drives import LibraryDrives, library_drives
from api.photos.paths import is_valid_path, library_roots
from api.runtime.drives import (
    DriveIdentity,
    drive_identity,
    drive_of,
    is_network_drive,
    on_another_drive,
)

LOOK_SECONDS = 1.0
CONFIRMED_SECONDS = 60.0


DRIVE_NOT_CONNECTED = "drive_not_connected"
ANOTHER_DRIVE = "another_drive"
LOOKS_LIKE_ANOTHER_DRIVE = (
    "This looks like another drive, not the one with your photos."
)
COPIED_TO_A_NEW_DRIVE = "If you copied them to a new drive, scan your photos once."


class WrongDriveError(FileNotFoundError):
    pass


class _Mounted(NamedTuple):
    identity: DriveIdentity | None
    device: int


class _Confirmed(NamedTuple):
    mounted: _Mounted
    at: float
    right: bool


class _Look:
    def __init__(self, user: User, at: float) -> None:
        self.at = at
        self.drives = LibraryDrives(user)
        self.remote: dict[str, bool] = {}
        self.right: dict[str, bool] = {}


class RightDrives:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._looks: dict[int, _Look] = {}
        self._confirmed: dict[tuple[int, str], _Confirmed] = {}

    def forget(self) -> None:
        with self._lock:
            self._looks.clear()
            self._confirmed.clear()

    def is_right(self, owner_id: int, path: str, look_again: bool) -> bool:
        with self._lock:
            if look_again:
                self._looks.pop(owner_id, None)
            look = self._look(owner_id)
            drive = drive_of(path)
            if drive not in look.remote:
                look.remote[drive] = is_network_drive(drive)
            if look.remote[drive]:
                return True
            place = look.drives.place_of(path)
            if place not in look.right:
                look.right[place] = self._decide(owner_id, look, place, drive)
            return look.right[place]

    def another_is_there(self, owner_id: int, path: str) -> bool:
        with self._lock:
            away = self._look(owner_id).drives.away(path)
        return away is None or away.connected

    def _look(self, owner_id: int) -> _Look:
        now = time.monotonic()
        look = self._looks.get(owner_id)
        if look is None or now - look.at >= LOOK_SECONDS:
            look = _Look(User.objects.get(pk=owner_id), now)
            self._looks[owner_id] = look
        return look

    def _decide(self, owner_id: int, look: _Look, place: str, drive: str) -> bool:
        if not look.drives.undecided(place):
            return not look.drives.replaced(place)
        mounted = _mounted(drive)
        known = self._confirmed.get((owner_id, place))
        if mounted is None:
            return False
        if (
            known is None
            or known.mounted != mounted
            or look.at - known.at >= CONFIRMED_SECONDS
        ):
            known = _Confirmed(mounted, look.at, look.drives.confirmed(place))
            self._confirmed[owner_id, place] = known
        return known.right


def _mounted(drive: str) -> _Mounted | None:
    try:
        return _Mounted(drive_identity(drive), os.stat(drive).st_dev)
    except OSError:
        return None


_right_drives = RightDrives()


def on_wrong_drive(owner_id: int | None, path: str, look_again: bool = False) -> bool:
    if (
        owner_id is None
        or not settings.LIBRARY_ON_ANY_DRIVE
        or not on_another_drive(path)
    ):
        return False
    return not _right_drives.is_right(owner_id, path, look_again)


def forget_drives() -> None:
    _right_drives.forget()


def wrong_drive_code(owner_id: int | None, path: str) -> str:
    there = owner_id is not None and _right_drives.another_is_there(owner_id, path)
    return ANOTHER_DRIVE if there else DRIVE_NOT_CONNECTED


def drive_problem(photo: Photo) -> str | None:
    path = photo.main_file.path if photo.main_file else ""
    if not path:
        return None
    if on_wrong_drive(photo.owner_id, path):
        return wrong_drive_code(photo.owner_id, path)
    if os.path.exists(path):
        return None
    drives = library_drives(photo.owner)
    if drives is not None:
        away = drives.away(path)
        if away is None:
            return None
        return ANOTHER_DRIVE if away.connected else DRIVE_NOT_CONNECTED
    roots = [root for root in library_roots(photo.owner) if is_valid_path(path, root)]
    gone = bool(roots) and not any(map(os.path.isdir, roots))
    return DRIVE_NOT_CONNECTED if gone else None


def drive_problem_text(code: str, what: str) -> str:
    if code == ANOTHER_DRIVE:
        return (
            f"{LOOKS_LIKE_ANOTHER_DRIVE} Plug in the drive with your photos and try"
            f" again. {COPIED_TO_A_NEW_DRIVE}"
        )
    return f"The drive with this {what} is not connected. Plug it in and try again."
