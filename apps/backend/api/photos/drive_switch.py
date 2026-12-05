import logging
import os
from collections.abc import Iterable
from typing import Any, Literal, NamedTuple

from django.conf import settings
from django.db import transaction
from django.db.models import Q, QuerySet, TextField, Value
from django.db.models.functions import Concat, Substr
from django.utils import timezone

from api.accounts.directories import directories_overlap
from api.accounts.library_lock import hold_library_folders
from api.jobs.queue import lock_all_starts
from api.models.file import File, FileCopy
from api.models.library_drive import LibraryDrive
from api.models.library_folder import LibraryFolder
from api.models.library_mount import LibraryMount
from api.models.long_running_job import LongRunningJob
from api.models.pending_move import PendingMove, PendingMoveFile
from api.models.staged_deletion import StagedDeletion
from api.models.user import User
from api.photos.known_photos import (
    Share,
    known_files,
    photos_found,
    photos_not_there,
)
from api.photos.library_drives import LibraryDrives
from api.photos.paths import folder_path_q, is_valid_path, library_roots
from api.runtime.drives import (
    Drive,
    DriveIdentity,
    connected_drives,
    drive_identity,
    drive_of,
    on_another_drive,
    same_drive,
)

logger = logging.getLogger(__name__)


Kind = Literal["known", "renamed", "unknown", "another"]

ENOUGH: dict[Kind, Share] = {
    "known": "any",
    "renamed": "most",
    "unknown": "most",
    "another": "all",
}


class SwitchRefusedError(Exception):
    pass


class JobsRunningError(SwitchRefusedError):
    pass


class FoldersChangedError(SwitchRefusedError):
    pass


class LibraryPlace(NamedTuple):
    user: User
    folder: str


class FoundDrive(NamedTuple):
    drive: Drive
    identity: DriveIdentity | None
    kind: Kind
    missing: int = 0

    @property
    def a_copy(self) -> bool:
        return self.kind == "another" or self.missing > 0


def places_by_drive() -> dict[str, list[LibraryPlace]]:
    places: dict[str, list[LibraryPlace]] = {}
    if not settings.LIBRARY_ON_ANY_DRIVE:
        return places
    for user in User.objects.exclude(scan_directory="").order_by("pk"):
        for folder in library_roots(user):
            if on_another_drive(folder):
                places.setdefault(drive_of(folder), []).append(
                    LibraryPlace(user, folder)
                )
    return places


def on_drive(path: str, old: str, new: str) -> str:
    return new + path[len(old) :]


def places_here(places: Iterable[LibraryPlace]) -> list[LibraryPlace]:
    return [place for place in places if LibraryDrives(place.user).holds(place.folder)]


def learn_drives(places: Iterable[LibraryPlace]) -> None:
    for user, folder in places:
        LibraryDrives(user).learn(folder)


def find_drive(old: str, places: list[LibraryPlace]) -> list[FoundDrive]:
    found = []
    for drive in connected_drives():
        if drive.path == old or drive.remote:
            continue
        identity = drive_identity(drive.path)
        kind = _kind(places, identity)
        if _holds_all(old, drive.path, places, ENOUGH[kind]):
            missing = _not_there(old, drive.path, places) if kind == "unknown" else 0
            found.append(FoundDrive(drive, identity, kind, missing))
    return found


def _not_there(old: str, new: str, places: list[LibraryPlace]) -> int:
    return sum(
        photos_not_there(user, folder, lambda path: on_drive(path, old, new))
        for user, folder in places
    )


def _holds_all(old: str, new: str, places: list[LibraryPlace], share: Share) -> bool:
    any_photos = False
    for user, folder in places:
        target = on_drive(folder, old, new)
        found = photos_found(
            user,
            known_files(user, folder),
            share,
            lambda path: on_drive(path, old, new),
        )
        if found is None and not os.path.lexists(target):
            continue
        if found is False or not _readable(target):
            return False
        any_photos = any_photos or found is True
    return any_photos


def _readable(folder: str) -> bool:
    try:
        with os.scandir(folder) as entries:
            next(entries, None)
    except OSError:
        return False
    return True


def _kind(places: list[LibraryPlace], now: DriveIdentity | None) -> Kind:
    remembered = [LibraryDrives(user).remembered(folder) for user, folder in places]
    answers = {same_drive(known, now) for known in remembered if known is not None}
    if False in answers:
        return "another"
    if answers == {True}:
        return "known"
    return "renamed" if answers and now is not None else "unknown"


def certain(found: list[FoundDrive]) -> FoundDrive | None:
    maybe = [drive for drive in found if drive.kind != "another"]
    return maybe[0] if len(maybe) == 1 and maybe[0].kind == "known" else None


def switch_drive(old: str, new: FoundDrive, places: list[LibraryPlace]) -> None:
    with transaction.atomic():
        lock_all_starts()
        if LongRunningJob.objects.running().exists():
            raise JobsRunningError
        hold_library_folders()
        if _folders(places_by_drive().get(old, [])) != _folders(places):
            raise FoldersChangedError
        if any(
            _taken(on_drive(place.folder, old, new.drive.path), old) for place in places
        ):
            raise SwitchRefusedError("the place on the other drive is in the library")
        former = _former_folders(old, new, places)
        for user, folder in places:
            _move_folder(user, folder, old, new)
        for row in former:
            _move_files(row.owner, row.folder, old, new.drive.path)
            _move_memory(
                row.owner,
                row.folder,
                on_drive(row.folder, old, new.drive.path),
                new.identity,
            )
    logger.info(
        "Switched %s library folders to the photo drive's new place", len(places)
    )


def _folders(places: Iterable[LibraryPlace]) -> set[tuple[int, str]]:
    return {(user.pk, folder) for user, folder in places}


def _former_folders(
    old: str, new: FoundDrive, places: Iterable[LibraryPlace]
) -> list[LibraryDrive]:
    in_library = _folders(places)
    return [
        row
        for row in LibraryDrive.objects.select_related("owner").order_by("pk")
        if (row.owner_id, row.folder) not in in_library
        and on_another_drive(row.folder)
        and drive_of(row.folder) == old
        and same_drive(DriveIdentity(row.volume, row.label), new.identity)
        and not _taken(on_drive(row.folder, old, new.drive.path), old)
    ]


def _taken(target: str, old: str) -> bool:
    others = [
        folder
        for other in User.objects.exclude(scan_directory="")
        for folder in library_roots(other)
        if drive_of(folder) != old
    ]
    taken = any(
        directories_overlap(target, folder, os.path.normcase) for folder in others
    )
    below = folder_path_q("path", target)
    return (
        taken
        or File.objects.filter(below).exists()
        or FileCopy.objects.filter(below).exists()
    )


def _move_folder(user: User, folder: str, old: str, new: FoundDrive) -> None:
    target = on_drive(folder, old, new.drive.path)
    _move_files(user, folder, old, new.drive.path)
    _move_user(user, folder, old, new.drive.path)
    LibraryFolder.objects.owned_by(user).filter(path=folder).update(path=target)
    _move_memory(user, folder, target, None if new.missing else new.identity)


def _move_files(user: User, folder: str, old: str, new: str) -> None:
    _move_indexed(folder, old, new)
    for rows, columns in (
        (File.objects, ["path"]),
        (FileCopy.objects, ["path"]),
        (StagedDeletion.objects, ["path", "staged_path"]),
        (PendingMoveFile.objects, ["source", "dest", "staging"]),
    ):
        for column in columns:
            _move_column(rows.all(), column, folder, old, new)
    LibraryMount.objects.owned_by(user).filter(
        Q(path=folder) | folder_path_q("path", folder)
    ).delete()


def _moved(path: str, folder: str, old: str, new: str) -> str:
    return on_drive(path, old, new) if is_valid_path(path, folder) else path


def _move_indexed(folder: str, old: str, new: str) -> None:
    for move in PendingMove.objects.exclude(indexed=[]):
        move.indexed = [_moved(path, folder, old, new) for path in move.indexed]
        move.save(update_fields=["indexed"])


def _move_column(
    rows: QuerySet[Any], column: str, folder: str, old: str, new: str
) -> None:
    rows.filter(folder_path_q(column, folder)).update(
        **{
            column: Concat(
                Value(new), Substr(column, len(old) + 1), output_field=TextField()
            )
        }
    )


def _move_user(user: User, folder: str, old: str, new: str) -> None:
    row = User.objects.get(pk=user.pk)
    User.objects.filter(pk=user.pk).update(
        scan_directory=_moved(row.scan_directory, folder, old, new),
        upload_directory=_moved(row.upload_directory, folder, old, new)
        if row.upload_directory
        else "",
        excluded_folders=[
            _moved(path, folder, old, new) for path in row.excluded_folders
        ],
    )


def _move_memory(
    user: User, folder: str, target: str, identity: DriveIdentity | None
) -> None:
    rows = LibraryDrive.objects.owned_by(user)
    rows.filter(folder=target).delete()
    if identity is None:
        rows.filter(folder=folder).update(folder=target)
        return
    rows.filter(folder=folder).delete()
    LibraryDrive.objects.create(
        owner=user,
        folder=target,
        volume=identity.volume,
        label=identity.label,
        seen_at=timezone.now(),
    )
