import os
from collections import Counter
from collections.abc import Container, Iterable
from datetime import datetime
from itertools import islice
from typing import NamedTuple

from django.conf import settings
from django.db.models import Exists, OuterRef, QuerySet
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


class DriveAwayError(Exception):
    pass


class AwayPlace(NamedTuple):
    place: str
    connected: bool


class _Remembered(NamedTuple):
    folder: str
    identity: DriveIdentity | None
    seen_at: datetime


def _key(path: str) -> str:
    return os.path.normcase(os.path.normpath(path))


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
                row.folder,
                DriveIdentity(row.volume, row.label) if row.volume else None,
                row.seen_at,
            )
            for row in rows
        }
        self._witnesses: dict[str, list[str]] = {}
        self._has_known_photos: dict[str, bool] = {}
        self._known: Counter[str] = Counter()
        self._found: Counter[str] = Counter()
        self._gone: Counter[str] = Counter()
        self._counted_on: dict[str, DriveIdentity | None] = {}
        self._places: dict[str, tuple[str, bool] | None] = {}
        self.refresh()

    def refresh(self) -> None:
        self._unplugged: UnpluggedDrives | None = None
        self._identities: dict[str, DriveIdentity | None] = {}
        self._has_known_photos = {
            place: found for place, found in self._has_known_photos.items() if not found
        }

    def away(self, path: str) -> AwayPlace | None:
        if not on_another_drive(path):
            return None
        self._unplugged = self._unplugged or UnpluggedDrives()
        unplugged = self._unplugged.holding(path)
        if unplugged is not None:
            return AwayPlace(unplugged, False)
        known = self._folder_holding(path)
        same = self._same(known, path)
        if known is not None and same is False:
            return AwayPlace(known.folder, True)
        if same or os.path.lexists(path):
            return None
        place = self._root_holding(path) or top_folder(path)
        return None if self._known_photos_in(place) else AwayPlace(place, True)

    def undecided(self, path: str) -> bool:
        return (
            on_another_drive(path)
            and self._same(self._folder_holding(path), path) is None
        )

    def forget(self, paths: Container[str]) -> None:
        for place, witnesses in list(self._witnesses.items()):
            left = [path for path in witnesses if path not in paths]
            if left or not witnesses:
                self._witnesses[place] = left
            else:
                del self._witnesses[place]

    def before_import(self) -> None:
        for root in self.roots:
            if not on_another_drive(root):
                continue
            known = self._remembered.get(_key(root))
            if known is None:
                self._save(root, None)
            elif not self._files_in(root, known.seen_at).exists():
                self._save(root, known.identity)

    def counted(self, path: str, found: bool, added_on: datetime) -> None:
        place = self._place_of(path)
        if place is None:
            return
        folder, in_library = place
        key = _key(folder)
        remembered = self._remembered.get(key)
        known = remembered is None or added_on <= remembered.seen_at
        if found and known:
            witnesses = self._witnesses.setdefault(key, [])
            if len(witnesses) < WITNESSES:
                witnesses.append(path)
        if not in_library:
            return
        if key not in self._counted_on:
            self._counted_on[key] = drive_identity(drive_of(folder))
        self._known[key] += known
        self._found[key] += found and known
        self._gone[key] += not found

    def remember(self, accept: bool) -> None:
        for root in self.roots:
            if not on_another_drive(root):
                continue
            now = drive_identity(drive_of(root))
            if now != self._counted_on.get(_key(root)):
                continue
            remembered = self._remembered.get(_key(root))
            known = None if remembered is None else remembered.identity
            if now is None and known is not None:
                continue
            if accept or self._confirmed(_key(root), known, now):
                self._save(root, now)

    def _confirmed(
        self, key: str, known: DriveIdentity | None, now: DriveIdentity | None
    ) -> bool:
        if same_drive(known, now):
            return True
        if known is not None and now is not None and known.volume == now.volume:
            return not self._known[key] or 2 * self._found[key] > self._known[key]
        return not self._gone[key]

    def _save(self, folder: str, identity: DriveIdentity | None) -> None:
        volume, label = identity or ("", "")
        values = {"volume": volume, "label": label, "seen_at": timezone.now()}
        LibraryDrive.objects.owned_by(self.user).update_or_create(
            folder=folder,
            defaults=values,
            create_defaults={"owner": self.user, **values},
        )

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

    def _same(self, known: _Remembered | None, path: str) -> bool | None:
        if known is None or known.identity is None:
            return None
        return same_drive(known.identity, self._identity(drive_of(path)))

    def _identity(self, drive: str) -> DriveIdentity | None:
        if drive not in self._identities:
            self._identities[drive] = drive_identity(drive)
        return self._identities[drive]

    def _known_photos_in(self, place: str) -> bool:
        key = _key(place)
        if key not in self._has_known_photos:
            if key not in self._witnesses:
                self._witnesses[key] = self._witnesses_in(place)
            self._has_known_photos[key] = any(map(os.path.isfile, self._witnesses[key]))
        return self._has_known_photos[key]

    def _witnesses_in(self, place: str) -> list[str]:
        remembered = self._remembered.get(_key(place))
        files = self._files_in(place, remembered.seen_at if remembered else None)
        kept = Photo.objects.owned_by(self.user).filter(
            files=OuterRef("pk"), in_trashcan=False
        )
        found: list[str] = []
        for part in (files.filter(Exists(kept)), files.exclude(Exists(kept))):
            paths = part.order_by("pk").values_list("path", flat=True)
            here = (path for path in paths.iterator() if self._in_place(path, place))
            found.extend(islice(here, WITNESSES - len(found)))
        return found

    def _files_in(self, place: str, until: datetime | None) -> QuerySet[File]:
        photos = Photo.objects.owned_by(self.user).filter(files=OuterRef("pk"))
        if until is not None:
            photos = photos.filter(added_on__lte=until)
        return File.objects.filter(folder_path_q("path", place)).filter(Exists(photos))

    def _in_place(self, path: str, place: str) -> bool:
        return _key(self._root_holding(path) or top_folder(path)) == _key(place)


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
