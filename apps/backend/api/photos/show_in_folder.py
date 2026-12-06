import logging
import os
import threading
import time
from collections.abc import Callable, Sequence
from enum import Enum
from queue import Empty, SimpleQueue

from api.models import File, NextcloudFolder, Photo, User
from api.photos.files import on_disk, says_gone
from api.photos.library_drives import LibraryDrives
from api.photos.paths import is_valid_path, library_of, nextcloud_media_root

logger = logging.getLogger(__name__)

ANSWER_SECONDS = 6.0
LATEST_SECONDS = 30.0
AT_ONCE = 3
ERROR_NOT_READY = 21

ShowFiles = Callable[[Sequence[str]], None]


class Outcome(Enum):
    SHOWN = "shown"
    WAITING = "waiting"
    BUSY = "busy"
    DRIVE_AWAY = "drive_away"
    ANOTHER_DRIVE = "another_drive"
    NOT_READABLE = "not_readable"
    FILE_MISSING = "file_missing"
    FAILED = "failed"


class NotInLibraryError(Exception):
    pass


_free_places = threading.BoundedSemaphore(AT_ONCE)


def _folder(path: str) -> str:
    return os.path.normcase(os.path.dirname(os.path.normpath(path)))


def _in_own_nextcloud_folder(user: User, path: str) -> bool:
    names = NextcloudFolder.objects.filter(user=user).values_list("name", flat=True)
    return any(
        is_valid_path(path, os.path.join(nextcloud_media_root(), name))
        for name in names
        if name
    )


def _belongs_to(user: User, path: str) -> bool:
    return library_of(user).contains(path) or _in_own_nextcloud_folder(user, path)


def files_to_show(photo: Photo) -> list[str]:
    main = photo.main_file
    if main is None or not main.path:
        return []
    if not _belongs_to(photo.owner, main.path):
        raise NotInLibraryError
    others = (
        photo.files.exclude(pk=main.pk)
        .exclude(type=File.METADATA_FILE)
        .exclude(missing=True)
        .order_by("path")
        .values_list("path", flat=True)
    )
    folder = _folder(main.path)
    return [main.path, *(path for path in others if _folder(path) == folder)]


def _is_forbidden(error: OSError) -> bool:
    no_medium = getattr(error, "winerror", None) == ERROR_NOT_READY
    return isinstance(error, PermissionError) and not no_medium


def _reading_problem(path: str) -> Outcome | None:
    try:
        os.stat(path)
    except ValueError:
        return Outcome.FILE_MISSING
    except OSError as error:
        if says_gone(error):
            return Outcome.FILE_MISSING
        return Outcome.NOT_READABLE if _is_forbidden(error) else Outcome.DRIVE_AWAY
    return None


def _problem_with(path: str, drives: LibraryDrives | None) -> Outcome | None:
    problem = _reading_problem(path)
    if problem is not None:
        return problem
    away = drives.away(path) if drives is not None else None
    if away is None:
        return None
    return Outcome.ANOTHER_DRIVE if away.connected else Outcome.DRIVE_AWAY


def _show(
    paths: Sequence[str],
    show_files: ShowFiles,
    drives: LibraryDrives | None,
    asked: float,
) -> Outcome:
    main, *others = paths
    problem = _problem_with(main, drives)
    if problem is not None:
        return problem
    found = [main, *(path for path in others if on_disk(path))]
    if time.monotonic() - asked > LATEST_SECONDS:
        return Outcome.WAITING
    show_files(found)
    return Outcome.SHOWN


def show(
    paths: Sequence[str], show_files: ShowFiles, drives: LibraryDrives | None = None
) -> Outcome:
    if not paths:
        return Outcome.FILE_MISSING
    if not _free_places.acquire(blocking=False):
        return Outcome.BUSY
    asked = time.monotonic()
    answer: SimpleQueue[Outcome] = SimpleQueue()

    def work() -> None:
        outcome = Outcome.FAILED
        try:
            outcome = _show(paths, show_files, drives, asked)
        except Exception:
            logger.exception("The file manager could not show a file")
        finally:
            _free_places.release()
            answer.put(outcome)

    threading.Thread(target=work, daemon=True, name="show-in-folder").start()
    try:
        return answer.get(timeout=ANSWER_SECONDS)
    except Empty:
        return Outcome.WAITING
