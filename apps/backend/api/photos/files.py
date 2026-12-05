"""The files behind a photo: detaching the missing ones, removing a photo
together with the files only it uses, moving a photo's files to another
folder and renaming them.

Moved out of ``Photo``; every function takes the photo as its first argument.
"""

from __future__ import annotations

import contextlib
import enum
import errno
import logging
import os
import uuid
from collections.abc import (
    Callable,
    Collection,
    Container,
    Iterable,
    Iterator,
    Mapping,
)
from datetime import datetime
from typing import TYPE_CHECKING, Literal, NamedTuple

from django.conf import settings
from django.db import transaction
from django.db.models import Exists, OuterRef, Q, QuerySet
from django.utils import timezone

from api.metadata.file_claim import claim_file, file_claim_ends, release_file
from api.metadata.reader import existing_sidecars
from api.models.file import File, FileCopy, hash_owner_part
from api.models.photo_search import PhotoSearch
from api.models.staged_deletion import StagedDeletion
from api.models.user import User
from api.photos import indexed_mtimes, pending_moves
from api.photos.allowed_folders import UnpluggedDrives
from api.photos.known_files import UnknownFileError, recognise
from api.photos.known_photos import FileState, state_of
from api.photos.library_drives import DriveAwayError, LibraryDrives, library_drives
from api.photos.no_replace import NotHeldError, move_without_replacing
from api.photos.paths import STAGED_FOR_DELETION_SUFFIX
from api.photos.right_drive import on_wrong_drive

if TYPE_CHECKING:
    from api.models.duplicate import Duplicate
    from api.models.photo import Photo
    from api.models.photo_stack import PhotoStack

logger = logging.getLogger(__name__)


GONE_ERRNOS = frozenset({errno.ENOENT, errno.ENOTDIR})
UNREACHABLE_SHARE_WINERRORS = frozenset({53, 67})


def says_gone(error: OSError) -> bool:
    if getattr(error, "winerror", None) in UNREACHABLE_SHARE_WINERRORS:
        return False
    return error.errno in GONE_ERRNOS


def on_disk(path: str) -> bool | None:
    try:
        os.stat(path)
    except OSError as error:
        return False if says_gone(error) else None
    except ValueError:
        return False
    return True


def missing_files(
    photo: Photo,
    among: Container[str] | None = None,
    unreadable: list[File] | None = None,
) -> list[File]:
    """The photo's files that are gone from disk.

    A file whose own path is gone but which has an exact copy on disk (a
    ``FileCopy``, #2417) is not missing: the copy takes the file over here,
    as the next scan would, so the photo is not flagged missing meanwhile.
    ``among``: only look at the files at these paths (#2728).
    """
    gone: list[File] = []
    for file in photo.files.all():
        if among is not None and file.path not in among:
            continue
        state = _on_disk(file)
        if state is False:
            gone.append(file)
        elif state is None and unreadable is not None:
            unreadable.append(file)
    return gone


def _on_disk(file: File) -> bool | None:
    state = on_disk(file.path) if file.path else False
    if state is not False:
        return state
    unknown = False
    for copy in file.copies.values_list("path", flat=True):
        copy_state = on_disk(copy)
        if copy_state:
            logger.info("a copy takes over the missing file %s", file.hash)
            file.take_over_copy(copy)
            return True
        unknown = unknown or copy_state is None
    return None if unknown else False


def detach_missing_files(photo: Photo, missing: list[File] | None = None) -> None:
    """Unlink files that are gone from disk and flag them missing.

    ``missing`` is the result of ``missing_files(photo)`` when the caller has
    already looked (the scan checks the whole library before it changes
    anything); without it the files are checked here.

    The scan runs this over every photo in the library, from rows it loaded
    in pages of thousands. Saving each one whole wrote those old values back
    over anything that changed in the meantime -- a rating given while the
    scan ran, a field another job had just filled in -- and bumped every
    ``last_modified``, so a removed photo never got old enough for
    ``cleanup_deleted_photos``. Only a photo that actually lost a file is
    touched, and only its ``last_modified``: the relation itself is already
    written by ``remove()``, and the bump is what tells the sync feed.
    """
    if missing is None:
        missing = missing_files(photo)
    for file in missing:
        photo.files.remove(file)
        file.missing = True
        file.save()
    if missing and not stand_in_for_main_file(photo):
        photo.save(update_fields=["last_modified"])


def free_for_main(photo: Photo, files: QuerySet[File]) -> QuerySet[File]:
    from api.models.photo import Photo

    others = Photo.objects.owned_by(photo.owner).exclude(pk=photo.pk)
    return files.exclude(main_photo__in=others)


def stand_in_for_main_file(photo: Photo) -> bool:
    from api.directory_watcher.file_grouping import select_main_file
    from api.editing import renditions

    gone = File.objects.filter(pk=photo.main_file_id, missing=True).first()
    if gone is None:
        return False
    survivors = free_for_main(
        photo, photo.files.exclude(type=File.METADATA_FILE).exclude(missing=True)
    )
    stand_in = select_main_file(list(survivors))
    if stand_in is None:
        return False
    photo.main_file = stand_in
    photo.video = stand_in.type == File.VIDEO
    photo.save(update_fields=["main_file", "video"])
    logger.info(
        "photo %s: main file %s is gone, %s stands in",
        photo.image_hash,
        gone.hash,
        stand_in.hash,
    )
    renditions.follow_main_file(photo)
    return True


def stand_in_for_gone_main_files(photos: QuerySet[Photo]) -> int:
    on_disk = photos.model.files.through.objects.filter(
        photo_id=OuterRef("pk"), file__missing=False
    ).exclude(file__type=File.METADATA_FILE)
    flagged = photos.filter(main_file__missing=True).filter(Exists(on_disk))
    return sum(stand_in_for_main_file(photo) for photo in flagged.iterator())


class FirstLook(NamedTuple):
    drives: LibraryDrives
    recognised: Mapping[str, FileState]


class _DrivesOfOwners:
    def __init__(self) -> None:
        self._drives: dict[int | None, LibraryDrives | None] = {}

    def of(self, photo: Photo) -> LibraryDrives | None:
        return self._of_user(photo.owner)

    def of_entry(self, entry: StagedDeletion) -> LibraryDrives | None:
        if not settings.LIBRARY_ON_ANY_DRIVE:
            return None
        return self._of_user(_owner_of(entry))

    def _of_user(self, owner: User | None) -> LibraryDrives | None:
        if owner is None:
            return None
        if owner.pk not in self._drives:
            self._drives[owner.pk] = library_drives(owner)
        return self._drives[owner.pk]


def remove_photo(
    photo: Photo,
    trashed_before: datetime | None = None,
    look: FirstLook | None = None,
) -> bool:
    """Delete the photo's unshared files from disk and mark it removed.

    Only a photo still in the trash and not removed yet: the row is re-read,
    so a photo restored after a caller listed it (Empty trash) is left alone
    and False comes back. Files another photo still uses are only unlinked.
    Stacks and duplicate groups left with one photo or none are dissolved.

    All or nothing: the files are first renamed aside, and one that cannot
    be (a read-only library) puts the others back and rolls the rows back,
    so the photo stays in the trash whole. The renamed files are deleted
    once the removal is committed.
    """
    from api.models.photo import Photo
    from api.models.photo_stack import PhotoStack
    from api.models.stack_locks import lock_stacks
    from api.photos.file_removal import remove_files_named_after

    token = uuid.uuid4()
    journal = _journal_staging(photo, token)
    staged: list[tuple[str, str]] = []
    try:
        with transaction.atomic():
            _claim_journal(token, len(journal))
            lock_stacks(
                PhotoStack.objects.filter(photos=photo),
                Photo.objects.filter(pk=photo.pk),
            )
            if not _mark_removed(photo, trashed_before):
                StagedDeletion.objects.filter(token=token).delete()
                return False
            dissolve_groups(photo)
            staged = _stage_for_deletion(_unlink_files(photo), journal, look)
            remove_files_named_after(photo.image_hash)
            transaction.on_commit(lambda: _delete_staged(staged, token, look))
    except Exception:
        _put_back(staged)
        _forget_settled(token, look)
        raise
    return True


class StagingNotJournaledError(Exception):
    pass


def _journal_staging(photo: Photo, token: uuid.UUID) -> dict[str, str]:
    rows = [
        StagedDeletion(
            token=token,
            photo_id=photo.pk,
            file_hash=file.hash,
            path=file.path,
            staged_path=f"{file.path}.{uuid.uuid4().hex}{STAGED_FOR_DELETION_SUFFIX}",
        )
        for file in photo.files.all()
    ]
    StagedDeletion.objects.bulk_create(rows)
    return {row.path: row.staged_path for row in rows}


def _claim_journal(token: uuid.UUID, rows: int) -> None:
    claimed = StagedDeletion.objects.select_for_update().filter(token=token)
    if len(claimed.order_by("pk").values_list("pk", flat=True)) != rows:
        raise StagingNotJournaledError("a sweep settled the removal's journal rows")


def _forget_settled(token: uuid.UUID, look: FirstLook | None = None) -> None:
    owners = _DrivesOfOwners()
    settled = [
        entry.pk
        for entry in StagedDeletion.objects.filter(token=token)
        if not os.path.lexists(entry.staged_path)
        and _drive_is_here(entry, look.drives if look else owners.of_entry(entry))
    ]
    StagedDeletion.objects.filter(pk__in=settled).delete()


def _drive_is_here(entry: StagedDeletion, drives: LibraryDrives | None) -> bool:
    if drives is None:
        return UnpluggedDrives().holding(entry.staged_path) is None
    drives.refresh()
    return drives.away(entry.staged_path) is None


def _owner_of(entry: StagedDeletion) -> User | None:
    owner = User.objects.filter(photo__pk=entry.photo_id).first()
    salt = hash_owner_part(entry.file_hash)
    if owner is None and salt.isdigit():
        owner = User.objects.filter(pk=int(salt)).first()
    return owner


def _mark_removed(photo: Photo, trashed_before: datetime | None = None) -> bool:
    """Trashed to removed, in one conditional UPDATE; False if it was not trashed."""
    from api.models.photo import Photo

    now = timezone.now()
    still_trashed = Photo.objects.filter(pk=photo.pk, in_trashcan=True, removed=False)
    if trashed_before is not None:
        still_trashed = still_trashed.filter(trashed_at__lte=trashed_before)
    marked = still_trashed.update(
        removed=True, removed_at=now, main_file=None, last_modified=now
    )
    if marked:
        photo.removed, photo.removed_at, photo.main_file = True, now, None
    return bool(marked)


def _unlink_files(photo: Photo) -> list[str]:
    """Take the photo's files away; the paths of those only it used."""
    paths: list[str] = []
    for file in photo.files.select_for_update(of=("self",)).order_by("pk"):
        shared = (
            file.photo_set.exclude(pk=photo.pk).exists()
            or file.main_photo.exclude(pk=photo.pk).exists()
        )
        if shared:
            logger.info(
                "File %s is shared with other photos, unlinking only", file.hash
            )
            continue
        paths.append(file.path)
        file.delete()
    photo.files.clear()
    return paths


def _stage_for_deletion(
    paths: Iterable[str],
    journal: Mapping[str, str],
    look: FirstLook | None = None,
) -> list[tuple[str, str]]:
    """Rename each file on disk aside; on a failure put the renamed ones back."""
    paths = list(paths)
    if any(path not in journal for path in paths):
        raise StagingNotJournaledError(
            "a file joined the photo after its removal began"
        )
    staged: list[tuple[str, str]] = []
    try:
        for path in paths:
            if os.path.isfile(path):
                _refuse_unrecognised(path, look)
                os.replace(path, journal[path])
                staged.append((path, journal[path]))
            elif look is not None:
                _refuse_vanished(path, look)
                look.drives.refresh()
                _refuse_away(path, look.drives)
    except OSError, DriveAwayError:
        _put_back(staged)
        raise
    return staged


def _refuse_away(path: str, drives: LibraryDrives) -> None:
    if drives.away(path) is not None:
        raise DriveAwayError("the drive with the photo's file is not connected")


def _refuse_unrecognised(path: str, look: FirstLook | None) -> None:
    if look is None or not look.drives.undecided(path):
        return
    if look.recognised.get(path) != state_of(path):
        raise UnknownFileError("the file is not the one that was looked at")


def _refuse_vanished(path: str, look: FirstLook) -> None:
    if path in look.recognised:
        raise DriveAwayError("the file was there a moment ago")


def _put_back(staged: list[tuple[str, str]]) -> None:
    for path, aside in reversed(staged):
        if os.path.lexists(path):
            logger.warning("A file took the path of a staged file, leaving it staged")
            continue
        try:
            os.replace(aside, path)
        except OSError:
            logger.exception("Could not put back the file renamed to %s", aside)


def _delete_staged(
    staged: list[tuple[str, str]], token: uuid.UUID, look: FirstLook | None = None
) -> None:
    deleted = []
    for _path, aside in staged:
        try:
            os.remove(aside)
        except OSError:
            logger.exception("Could not delete the removed file %s", aside)
        else:
            deleted.append(aside)
    StagedDeletion.objects.filter(token=token, staged_path__in=deleted).delete()
    _forget_settled(token, look)


def dissolve_groups(photo: Photo) -> None:
    """Drop the photo from its stacks and duplicate groups, and dissolve a
    group left with one photo or none."""
    from api.models.photo_stack import PhotoStack

    groups: list[PhotoStack | Duplicate] = [
        *photo.stacks.select_for_update(of=("self",)).order_by("pk"),
        *photo.duplicates.select_for_update(of=("self",)).order_by("pk"),
    ]
    photo.stacks.clear()
    photo.duplicates.clear()
    for group in groups:
        remaining = group.photos.filter(removed=False).count()
        if remaining <= 1:
            logger.info(
                "Deleting %s %s - only %s photos remaining",
                type(group).__name__,
                group.id,
                remaining,
            )
            group.photos.clear()
            group.delete()
        elif isinstance(group, PhotoStack) and group.primary_photo_id == photo.pk:
            group.auto_select_primary()


class StagedSweep(NamedTuple):
    restored: int
    deleted: int
    kept: int
    failed: int


STAGED_SWEEP_FUNC = "api.photos.files.sweep_staged_deletions"

SweepOutcome = Literal["restored", "deleted", "kept", "failed", "settled", "busy"]


def sweep_staged_deletions() -> StagedSweep:
    expired = StagedDeletion.objects.lease_expired().order_by("pk")
    owners = _DrivesOfOwners()
    outcomes = [
        _settle_staged(pk, owners) for pk in expired.values_list("pk", flat=True)
    ]
    sweep = StagedSweep(
        outcomes.count("restored"),
        outcomes.count("deleted"),
        outcomes.count("kept"),
        outcomes.count("failed"),
    )
    if any(sweep):
        logger.info(
            "Staged deletions: %s files put back, %s deleted, %s kept, %s failed",
            *sweep,
        )
    return sweep


def _settle_staged(pk: int, owners: _DrivesOfOwners) -> SweepOutcome:
    with transaction.atomic():
        entry = (
            StagedDeletion.objects.select_for_update(skip_locked=True)
            .filter(pk=pk)
            .first()
        )
        if entry is None or not _drive_is_here(entry, owners.of_entry(entry)):
            return "busy"
        outcome = _settle_by_references(entry, _referenced_paths(entry))
        if outcome != "failed":
            entry.delete()
        return outcome


def _settle_by_references(entry: StagedDeletion, paths: list[str]) -> SweepOutcome:
    keys = {_path_key(path) for path in paths}
    if _path_key(entry.staged_path) in keys:
        logger.warning("Staged file %s is in use, keeping it", entry.file_hash)
        return "kept"
    if _path_key(entry.path) in keys:
        return _restore_staged(entry)
    if paths and not any(os.path.lexists(path) for path in paths):
        return _restore_staged(entry)
    return _discard_staged(entry)


def _referenced_paths(entry: StagedDeletion) -> list[str]:
    paths = [entry.path, entry.staged_path]
    files = File.objects.select_for_update().filter(
        Q(pk=entry.file_hash) | Q(path__in=paths)
    )
    copies = FileCopy.objects.filter(Q(file_id=entry.file_hash) | Q(path__in=paths))
    return [
        *files.order_by("pk").values_list("path", flat=True),
        *copies.values_list("path", flat=True),
    ]


def _path_key(path: str) -> str:
    return os.path.normcase(os.path.abspath(path))


def _restore_staged(entry: StagedDeletion) -> SweepOutcome:
    if not os.path.lexists(entry.staged_path):
        return "settled"
    target = _free_restore_path(entry.path)
    if target is None:
        logger.warning("No free name to restore staged file %s", entry.file_hash)
        return "failed"
    if target != entry.path:
        logger.warning(
            "The path of file %s is taken, restoring it next to it", entry.file_hash
        )
    try:
        os.replace(entry.staged_path, target)
    except OSError:
        logger.exception("Could not put back the staged file %s", entry.file_hash)
        return "failed"
    return "restored"


def _free_restore_path(path: str) -> str | None:
    if not os.path.lexists(path):
        return path
    stem, ext = os.path.splitext(path)
    siblings = [f"{stem} (restored){ext}"] + [
        f"{stem} (restored {number}){ext}"
        for number in range(2, MAX_RENAME_ATTEMPTS + 1)
    ]
    return next((name for name in siblings if not is_taken(name)), None)


def _discard_staged(entry: StagedDeletion) -> SweepOutcome:
    try:
        os.remove(entry.staged_path)
    except FileNotFoundError:
        return "settled"
    except OSError:
        logger.exception("Could not delete the staged file %s", entry.file_hash)
        return "failed"
    return "deleted"


class Removal(NamedTuple):
    removed: int
    failed: list[Photo]
    skipped: list[Photo]
    drive_away: list[Photo]
    unrecognised: list[Photo]


def _first_look(photo: Photo, drives: LibraryDrives | None) -> FirstLook | None:
    if drives is None:
        return None
    files = list(photo.files.all())
    _refuse_any_away(files, drives)
    unsure = [file for file in files if drives.undecided(file.path)]
    try:
        return FirstLook(drives, recognise(photo, unsure))
    except OSError:
        _refuse_any_away(files, drives)
        raise


def _refuse_any_away(files: Iterable[File], drives: LibraryDrives) -> None:
    drives.refresh()
    for file in files:
        _refuse_away(file.path, drives)


def remove_photos(
    photos: Iterable[Photo],
    progress: Callable[[int], None] | None = None,
    trashed_before: datetime | None = None,
) -> Removal:
    """``remove_photo`` each photo, logging and skipping one that fails.

    One unreadable file or broken row must not stop the rest: Delete
    permanently, Empty trash and the trash retention all go through here.
    ``progress`` gets the number of photos handled so far after each one; an
    exception it raises (a job's cancel) stops the loop.
    """
    removed = 0
    failed: list[Photo] = []
    skipped: list[Photo] = []
    drive_away: list[Photo] = []
    unrecognised: list[Photo] = []
    owners = _DrivesOfOwners()
    for done, photo in enumerate(photos, start=1):
        try:
            look = _first_look(photo, owners.of(photo))
            if remove_photo(photo, trashed_before, look):
                removed += 1
                if look is not None:
                    look.drives.forget(look.recognised)
            else:
                skipped.append(photo)
        except UnknownFileError:
            unrecognised.append(photo)
        except DriveAwayError:
            drive_away.append(photo)
        except Exception:
            logger.exception(
                "Could not delete photo %s, skipping it.", photo.image_hash
            )
            failed.append(photo)
        if progress is not None:
            progress(done)
    return Removal(removed, failed, skipped, drive_away, unrecognised)


# ------------------------------------------------------------------ moving

#: What to do when a name is taken in the target folder (#352): give the photo's
#: files a free name (``IMG_1 (1).jpg``), or leave the photo where it is. A file
#: in the target folder is never overwritten.
OnConflict = Literal["rename", "skip"]

#: How many `` (n)`` suffixes a rename tries before it gives up.
MAX_RENAME_ATTEMPTS = 999


class MoveOutcome(enum.Enum):
    """What ``move_photo_files`` did with a photo."""

    MOVED = "moved"
    #: A name was taken in the target folder and ``on_conflict`` said skip.
    SKIPPED = "skipped"
    #: The photo already is in the target folder.
    UNCHANGED = "unchanged"


class MoveError(Exception):
    """A photo's files could not be moved; what had moved was moved back."""


class FileBusyError(MoveError):
    def __init__(self, photo: Photo, until: datetime) -> None:
        super().__init__(f"the file of photo {photo.image_hash} is being written")
        self.until = until


class MoveRefusedError(MoveError):
    pass


PLAN_ATTEMPTS = 3


@contextlib.contextmanager
def _holding_file(photo: Photo) -> Iterator[uuid.UUID]:
    claim = uuid.uuid4()
    if not claim_file(photo, claim, pending_moves.MOVE_LEASE):
        raise FileBusyError(photo, file_claim_ends(photo))
    try:
        _refuse_gone(photo)
        yield claim
    finally:
        if not pending_moves.holds(claim):
            release_file(photo, claim)


def _refuse_gone(photo: Photo) -> None:
    photo.refresh_from_db(fields=["in_trashcan", "removed"])
    if photo.main_file is None or photo.in_trashcan or photo.removed:
        raise MoveRefusedError(f"photo {photo.image_hash} is in the trash or gone")


def path_key(path: str) -> str:
    """``path`` as the file system compares it: absolute, normalised, case-folded on Windows."""
    return os.path.normcase(os.path.normpath(os.path.abspath(path)))


def photo_folder(photo: Photo) -> str:
    """The folder the photo's main file is in."""
    assert photo.main_file is not None
    return os.path.dirname(photo.main_file.path)


def files_to_move(photo: Photo) -> list[str]:
    """The files that move with ``photo``, as their paths, each once.

    Every file of the photo in its main file's folder that is on disk (the
    main file, RAW and JPEG variants, a Live Photo video, attached XMP
    sidecars), plus the XMP sidecars of each of those on disk, in both
    naming conventions (``IMG.xmp``, ``IMG.jpg.xmp``, #2505) even when they
    have no row. A file elsewhere, such as a Motion Photo video extracted
    into ``protected_media``, is not part of the library folder and stays.
    """
    assert photo.main_file is not None
    if on_wrong_drive(photo.owner_id, photo.main_file.path):
        return []
    folder = path_key(photo_folder(photo))
    found: dict[str, str] = {}
    for file in [photo.main_file, *photo.files.all()]:
        if path_key(os.path.dirname(file.path)) != folder:
            continue
        if not os.path.isfile(file.path):
            continue
        found.setdefault(path_key(file.path), file.path)
        if file.type == File.METADATA_FILE:
            continue
        for sidecar in existing_sidecars(file.path):
            found.setdefault(path_key(sidecar), sidecar)
    return sorted(found.values())


def _renamed(name: str, stem: str, suffix: str) -> str:
    """``name`` with ``suffix`` added after the photo's ``stem``.

    ``IMG_1.CR2`` and ``IMG_1.jpg.xmp`` of a photo whose main file is
    ``IMG_1.jpg`` become ``IMG_1 (1).CR2`` and ``IMG_1 (1).jpg.xmp``, so
    the scan still groups them as one photo.
    """
    if not suffix:
        return name
    if name.lower().startswith(stem.lower()):
        return name[: len(stem)] + suffix + name[len(stem) :]
    base, extension = os.path.splitext(name)
    return base + suffix + extension


def move_destinations(
    photo: Photo, sources: Collection[str], target_dir: str, suffix: str = ""
) -> dict[str, str]:
    """Where each of ``sources`` goes in ``target_dir``, with ``suffix`` after the stem."""
    assert photo.main_file is not None
    stem = os.path.splitext(os.path.basename(photo.main_file.path))[0]
    return {
        source: os.path.join(
            target_dir, _renamed(os.path.basename(source), stem, suffix)
        )
        for source in sources
    }


def is_taken(path: str) -> bool:
    """Whether a file is at ``path``, or the library has one recorded there."""
    return _on_disk_or_recorded(path) or pending_moves.is_destination(path)


def _on_disk_or_recorded(path: str) -> bool:
    return (
        os.path.lexists(path)
        or File.objects.filter(path=path).exists()
        or FileCopy.objects.filter(path=path).exists()
    )


def free_destinations(
    photo: Photo,
    sources: Collection[str],
    target_dir: str,
    reserved: Collection[str] = (),
) -> dict[str, str] | None:
    """The first renamed destinations (`` (1)``, `` (2)``, ...) that are all free.

    ``reserved`` holds the ``path_key`` of names another photo of the same
    move takes. None after ``MAX_RENAME_ATTEMPTS`` tries.
    """
    for attempt in range(1, MAX_RENAME_ATTEMPTS + 1):
        plan = move_destinations(photo, sources, target_dir, f" ({attempt})")
        if not any(
            path_key(dest) in reserved or is_taken(dest) for dest in plan.values()
        ):
            return plan
    return None


def _plan_move(
    photo: Photo, sources: list[str], target_dir: str, on_conflict: OnConflict
) -> dict[str, str] | None:
    """Where ``sources`` go, renamed if names are taken; None to skip the photo."""
    plan = move_destinations(photo, sources, target_dir)
    if not any(is_taken(dest) for dest in plan.values()):
        return plan
    if on_conflict == "skip":
        return None
    renamed = free_destinations(photo, sources, target_dir)
    if renamed is None:
        raise MoveError(f"no free name for photo {photo.image_hash}")
    return renamed


class _JournalTakenOverError(Exception):
    pass


def _move_back(moved: Mapping[str, str], journal: pending_moves.Journal) -> bool:
    """Undo the moves in ``moved`` (source -> destination), newest first."""
    for source, dest in reversed(list(moved.items())):
        if not journal.renew():
            logger.error(
                "a pending move sweep took a failed move over; not moving back"
            )
            return False
        try:
            move_without_replacing(
                dest,
                source,
                pending_moves.staging_back(source, journal.staging[source]),
                journal.renew,
                journal.noting(source),
            )
        except NotHeldError:
            logger.error(
                "a pending move sweep took a failed move over; not moving back"
            )
            return False
        except OSError as error:
            logger.error(
                "could not move a file back after a failed move: %s",
                error.strerror or type(error).__name__,
            )
            return False
    return True


def _move_one_file(source: str, dest: str, journal: pending_moves.Journal) -> None:
    if _on_disk_or_recorded(dest):
        raise MoveError("a file appeared in the target folder")
    try:
        move_without_replacing(
            source,
            dest,
            journal.staging[source],
            journal.renew,
            journal.noting(source),
        )
    except FileExistsError as error:
        raise MoveError("a file appeared in the target folder") from error
    except OSError as error:
        raise MoveError(error.strerror or type(error).__name__) from error


def _move_on_disk(journal: pending_moves.Journal, moved: dict[str, str]) -> None:
    for source, dest in journal.plan.items():
        if not journal.renew():
            raise _JournalTakenOverError
        _move_one_file(source, dest, journal)
        moved[source] = dest


def record_new_paths(
    photo: Photo, moved: Mapping[str, str], indexed: Collection[str]
) -> None:
    from api.photos.row_locks import lock_photos

    lock_photos([photo.pk], no_key=True)
    files = File.objects.select_for_update(no_key=True)
    for file in files.filter(path__in=list(moved)).order_by("pk"):
        source = file.path
        file.path = moved[source]
        fields = ["path"]
        if source in indexed:
            seen = indexed_mtimes.observe(file.path)
            file.indexed_mtime_ns = seen.mtime_ns
            file.indexed_sidecar_mtimes = dict(seen.sidecars)
            fields += ["indexed_mtime_ns", "indexed_sidecar_mtimes"]
        file.save(update_fields=fields)
    photo.save(update_fields=["last_modified"])
    search = PhotoSearch.objects.filter(photo=photo).first()
    if search is not None:
        # The folder names are searchable: search_captions holds the paths.
        search.recreate_search_captions()
        search.save()


def move_photo_files(
    photo: Photo, target_dir: str, on_conflict: OnConflict
) -> MoveOutcome:
    """Move every file of ``photo`` (``files_to_move``) into ``target_dir``.

    All or nothing: when one file cannot be moved, or the rows cannot be
    updated, the files already moved go back and ``MoveError`` is raised.
    Names taken in ``target_dir`` are renamed or skip the photo as
    ``on_conflict`` says; nothing is overwritten. The ``File`` rows follow
    (``File.path``, the scan's record of their times), ``last_modified`` is
    bumped for the sync feed, and thumbnails, named after the image hash,
    stay linked. ``target_dir`` must exist; the caller checked that it is
    inside the owner's library.
    """
    with _holding_file(photo) as claim:
        sources = files_to_move(photo)
        if not sources:
            raise MoveError(f"the files of photo {photo.image_hash} are not on disk")
        if path_key(photo_folder(photo)) == path_key(target_dir):
            return MoveOutcome.UNCHANGED
        if on_wrong_drive(photo.owner_id, target_dir):
            raise MoveError("the drive with the target folder is not connected")
        journal = _begin(
            photo,
            sources,
            lambda: _plan_move(photo, sources, target_dir, on_conflict),
            claim,
        )
        if journal is None:
            return MoveOutcome.SKIPPED
        _carry_out(photo, journal)
    logger.info("moved photo %s (%s files)", photo.image_hash, len(journal.plan))
    return MoveOutcome.MOVED


def _begin(
    photo: Photo,
    sources: list[str],
    plan_of: Callable[[], Mapping[str, str] | None],
    claim: uuid.UUID,
) -> pending_moves.Journal | None:
    indexed = set(indexed_mtimes.as_indexed(sources))
    for _ in range(PLAN_ATTEMPTS):
        plan = plan_of()
        if plan is None:
            return None
        try:
            return pending_moves.begin(photo, plan, indexed, claim)
        except pending_moves.DestinationPendingError:
            continue
        except pending_moves.MoveStillPendingError as error:
            raise MoveError("a pending move holds this photo") from error
    raise MoveError("the names other pending moves take kept changing")


def _carry_out(photo: Photo, journal: pending_moves.Journal) -> None:
    moved: dict[str, str] = {}
    try:
        _move_on_disk(journal, moved)
        with transaction.atomic():
            if not journal.end():
                raise _JournalTakenOverError
            record_new_paths(photo, moved, journal.indexed)
    except (_JournalTakenOverError, NotHeldError) as error:
        logger.error(
            "photo %s: a pending move sweep took its move over", photo.image_hash
        )
        raise MoveError("the pending move sweep took this move over") from error
    except Exception as error:
        if _move_back(moved, journal):
            journal.end()
        if isinstance(error, MoveError):
            raise
        logger.exception("photo %s: could not record its new paths", photo.image_hash)
        raise MoveError("the new paths could not be recorded") from error


# ---------------------------------------------------------------- renaming


def _restemmed(name: str, stem: str, new_stem: str) -> str:
    """``name`` of a file of the photo whose main file's stem is ``stem``, on ``new_stem``.

    Everything after the old stem stays: ``IMG_1.CR2`` and ``IMG_1.jpg.xmp``
    become ``<new>.CR2`` and ``<new>.jpg.xmp``, so the scan still groups them.
    A file named otherwise keeps its extension.
    """
    if name.lower().startswith(stem.lower()):
        return new_stem + name[len(stem) :]
    return new_stem + os.path.splitext(name)[1]


def rename_destinations(
    photo: Photo, sources: Collection[str], new_stem: str
) -> dict[str, str]:
    """Where each of ``sources`` goes when the photo is renamed to ``new_stem``."""
    assert photo.main_file is not None
    stem = os.path.splitext(os.path.basename(photo.main_file.path))[0]
    return {
        source: os.path.join(
            os.path.dirname(source),
            _restemmed(os.path.basename(source), stem, new_stem),
        )
        for source in sources
    }


def _is_identity(plan: Mapping[str, str]) -> bool:
    return all(path_key(source) == path_key(dest) for source, dest in plan.items())


def _rename_candidate(
    photo: Photo, sources: Collection[str], new_stem: str, attempt: int
) -> dict[str, str]:
    suffix = f" ({attempt})" if attempt else ""
    return rename_destinations(photo, sources, new_stem + suffix)


def _plan_is_free(plan: Mapping[str, str], reserved: Collection[str]) -> bool:
    keys = [path_key(dest) for dest in plan.values()]
    if len(set(keys)) < len(keys):
        # Two files of the photo would get one name.
        return False
    return not any(
        key in reserved or is_taken(dest)
        for key, dest in zip(keys, plan.values(), strict=True)
    )


def plan_rename(
    photo: Photo,
    sources: Collection[str],
    new_stem: str,
    reserved: Collection[str] = (),
) -> tuple[dict[str, str], int] | None:
    """Where ``sources`` go to give the photo the name ``new_stem``.

    A name that is taken gets the first free `` (1)``, `` (2)``, ...; the
    second number says which (0: the name as asked). None when the photo
    already has that name, or one of its `` (n)`` forms: renaming it again
    must not move it along. ``reserved`` holds the ``path_key`` of the
    names other photos of the same rename take. ``MoveError`` when no free
    name is found.
    """
    for attempt in range(MAX_RENAME_ATTEMPTS + 1):
        plan = _rename_candidate(photo, sources, new_stem, attempt)
        if _is_identity(plan):
            return None
        if _plan_is_free(plan, reserved):
            return plan, attempt
    raise MoveError(f"no free name for photo {photo.image_hash}")


def rename_photo_files(photo: Photo, new_stem: str) -> MoveOutcome:
    """Give every file of ``photo`` (``files_to_move``) the name ``new_stem``.

    The files stay in their folder and keep what follows the old stem
    (``rename_destinations``). A taken name gets `` (1)``, `` (2)``, ...
    (``plan_rename``); nothing is overwritten. All or nothing, with the rows
    following, as ``move_photo_files``. ``UNCHANGED`` when the photo has the
    name already.
    """
    with _holding_file(photo) as claim:
        sources = files_to_move(photo)
        if not sources:
            raise MoveError(f"the files of photo {photo.image_hash} are not on disk")
        journal = _begin(
            photo, sources, lambda: _rename_plan(photo, sources, new_stem), claim
        )
        if journal is None:
            return MoveOutcome.UNCHANGED
        _carry_out(photo, journal)
    logger.info("renamed photo %s (%s files)", photo.image_hash, len(journal.plan))
    return MoveOutcome.MOVED


def _rename_plan(
    photo: Photo, sources: Collection[str], new_stem: str
) -> dict[str, str] | None:
    planned = plan_rename(photo, sources, new_stem)
    return None if planned is None else planned[0]
