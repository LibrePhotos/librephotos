from __future__ import annotations

from collections.abc import Iterable

from api.directory_watcher.missing_guard import missing_photos_limit_off
from api.models import User
from api.photos.library_drives import another_drive_notice, library_drives
from api.photos.paths import is_valid_path


class OtherDrives:
    def __init__(self, user: User, roots: Iterable[str] | None = None) -> None:
        drives = library_drives(user, roots)
        held = drives is not None and not missing_photos_limit_off()
        self.places = drives.other_drives() if drives is not None and held else []

    def hold(self, path: str) -> bool:
        return any(is_valid_path(path, place) for place in self.places)

    def notices(self, paths: Iterable[str], outcome: str) -> list[str]:
        paths = list(paths)
        return [
            another_drive_notice(place, outcome)
            for place in self.places
            if any(is_valid_path(path, place) for path in paths)
        ]


def remember_drives(user: User, scanned: Iterable[str]) -> None:
    drives = library_drives(user)
    if drives is None:
        return
    drives.before_import()
    accept = missing_photos_limit_off()
    for root in scanned:
        if root in drives.roots:
            drives.learn(root, accept)


def swapped_meanwhile(user: User, paths: Iterable[str]) -> bool:
    drives = library_drives(user)
    return drives is not None and any(map(drives.replaced, paths))
