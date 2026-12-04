import os
from collections import Counter
from collections.abc import Iterable, Iterator
from datetime import datetime
from typing import NamedTuple

from django.conf import settings
from django.utils import timezone

from api.models.file import File
from api.models.library_drive import LibraryDrive
from api.models.photo import Photo
from api.models.user import User
from api.photos.allowed_folders import UnpluggedDrives
from api.photos.paths import folder_path_q, is_valid_path, library_roots
from api.runtime.drives import (
    DriveIdentity,
    drive_identity,
    drive_of,
    on_another_drive,
    same_drive,
)

WITNESSES = 200


class AwayPlace(NamedTuple):
    place: str
    connected: bool


class _Remembered(NamedTuple):
    folder: str
    identity: DriveIdentity
    seen_at: datetime


def _key(path: str) -> str:
    return os.path.normcase(os.path.normpath(path))


def _spread(paths: list[str], most: int) -> list[str]:
    step = max(1, -(-len(paths) // most))
    return paths[::step]


def top_folder(path: str) -> str:
    drive = drive_of(path)
    below = os.path.relpath(path, drive).split(os.sep)
    return os.path.join(drive, below[0]) if len(below) > 1 else drive


class LibraryDrives:
    def __init__(self, user: User, roots: Iterable[str] | None = None) -> None:
        self.user = user
        roots = library_roots(user) if roots is None else [root for root in roots]
        self.roots = [root for root in roots if root]
        rows = LibraryDrive.objects.owned_by(user)
        self._remembered = {
            _key(row.folder): _Remembered(
                row.folder, DriveIdentity(row.volume, row.label), row.seen_at
            )
            for row in rows
        }
        self._witnesses: dict[str, list[str]] = {}
        self._known: Counter[str] = Counter()
        self._found: Counter[str] = Counter()
        self._counted_on: dict[str, DriveIdentity | None] = {}
        self._places: dict[str, tuple[str, bool] | None] = {}
        self.refresh()

    def refresh(self) -> None:
        self._unplugged: UnpluggedDrives | None = None
        self._identities: dict[str, DriveIdentity | None] = {}
        self._has_known_photos: dict[str, bool] = {}

    def away(self, path: str) -> AwayPlace | None:
        if not on_another_drive(path):
            return None
        self._unplugged = self._unplugged or UnpluggedDrives()
        unplugged = self._unplugged.holding(path)
        if unplugged is not None:
            return AwayPlace(unplugged, False)
        known = self._folder_holding(path)
        if known is not None:
            same = same_drive(known.identity, self._identity(drive_of(path)))
            if same is not None:
                return None if same else AwayPlace(known.folder, True)
        if self._root_holding(path) is not None or os.path.lexists(path):
            return None
        place = top_folder(path)
        return None if self._known_photos_in(place) else AwayPlace(place, True)

    def counted(self, path: str, found: bool, added_on: datetime) -> None:
        place = self._place_of(path)
        if place is None:
            return
        folder, in_library = place
        if not in_library:
            witnesses = self._witnesses.setdefault(_key(folder), [])
            if found and len(witnesses) < WITNESSES:
                witnesses.append(path)
            return
        key = _key(folder)
        if key not in self._counted_on:
            self._counted_on[key] = drive_identity(drive_of(folder))
        known = self._remembered.get(key)
        if known is None or added_on <= known.seen_at:
            self._known[key] += 1
            self._found[key] += found

    def remember(self, accept: bool) -> None:
        for root in self.roots:
            if not on_another_drive(root):
                continue
            now = drive_identity(drive_of(root))
            if now is None or now != self._counted_on.get(_key(root)):
                continue
            if accept or self._confirmed(_key(root), now):
                LibraryDrive.objects.owned_by(self.user).update_or_create(
                    folder=root,
                    defaults={
                        "volume": now.volume,
                        "label": now.label,
                        "seen_at": timezone.now(),
                    },
                    create_defaults={
                        "owner": self.user,
                        "volume": now.volume,
                        "label": now.label,
                        "seen_at": timezone.now(),
                    },
                )

    def _confirmed(self, key: str, now: DriveIdentity) -> bool:
        known = self._remembered.get(key)
        if known is not None and same_drive(known.identity, now):
            return True
        if not self._known[key]:
            return known is not None
        return 2 * self._found[key] > self._known[key]

    def _place_of(self, path: str) -> tuple[str, bool] | None:
        folder = os.path.dirname(path)
        if folder not in self._places:
            self._places[folder] = self._find_place(path)
        return self._places[folder]

    def _find_place(self, path: str) -> tuple[str, bool] | None:
        if not on_another_drive(path):
            return None
        root = self._root_holding(path)
        return (top_folder(path), False) if root is None else (root, True)

    def _root_holding(self, path: str) -> str | None:
        holding = [root for root in self.roots if is_valid_path(path, root)]
        return max(holding, key=len, default=None)

    def _folder_holding(self, path: str) -> _Remembered | None:
        holding = [
            known
            for known in self._remembered.values()
            if is_valid_path(path, known.folder)
        ]
        return max(holding, key=lambda known: len(known.folder), default=None)

    def _identity(self, drive: str) -> DriveIdentity | None:
        if drive not in self._identities:
            self._identities[drive] = drive_identity(drive)
        return self._identities[drive]

    def _known_photos_in(self, place: str) -> bool:
        key = _key(place)
        if key not in self._has_known_photos:
            witnesses = self._witnesses.get(key) or _spread(
                sorted(self._recorded_in(place)), WITNESSES
            )
            self._has_known_photos[key] = any(map(os.path.isfile, witnesses))
        return self._has_known_photos[key]

    def _recorded_in(self, place: str) -> Iterator[str]:
        files = File.objects.filter(
            folder_path_q("path", place), photo__in=Photo.objects.owned_by(self.user)
        )
        for path in files.values_list("path", flat=True).distinct():
            if self._root_holding(path) is None and _key(top_folder(path)) == _key(
                place
            ):
                yield path


def drive_is_away(photo: Photo) -> bool:
    path = photo.main_file.path if photo.main_file else ""
    if not path or os.path.exists(path):
        return False
    drives = library_drives(photo.owner)
    if drives is not None:
        return drives.away(path) is not None
    roots = [root for root in library_roots(photo.owner) if is_valid_path(path, root)]
    return bool(roots) and not any(map(os.path.isdir, roots))


def library_drives(
    user: User, roots: Iterable[str] | None = None
) -> LibraryDrives | None:
    return LibraryDrives(user, roots) if settings.LIBRARY_ON_ANY_DRIVE else None
