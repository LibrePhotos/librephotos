import contextlib
import os
import secrets
import shutil
import uuid
import zlib
from collections.abc import Iterable, Iterator
from typing import NamedTuple

from django.db import connection
from django.db.models import Q

from api.models.photo import Photo
from api.models.user import User
from api.photos.media_files import calculate_hash

UPLOAD_FOLDER_LOCK = 0x4C55
NUMBERED_NAMES = 1000


class LibraryCopy(NamedTuple):
    path: str
    created: bool


class NoFreeNameError(Exception):
    pass


def folder_lock_key(folder: str) -> int:
    name = os.path.normcase(os.path.realpath(folder))
    return zlib.crc32(name.encode()) & 0x7FFFFFFF


def hold_uploads(folder: str) -> None:
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT pg_advisory_xact_lock(%s, %s)",
            [UPLOAD_FOLDER_LOCK, folder_lock_key(folder)],
        )


def candidate_names(folder: str, filename: str, image_hash: str) -> Iterator[str]:
    stem, extension = os.path.splitext(os.path.basename(filename))
    hashed = stem + "_" + image_hash
    yield os.path.join(folder, filename)
    yield os.path.join(folder, hashed + extension)
    for number in range(1, NUMBERED_NAMES + 1):
        yield os.path.join(folder, f"{hashed}_{number}{extension}")
    yield os.path.join(folder, f"{hashed}_{secrets.token_hex(8)}{extension}")


def stage_beside(staged_path: str, folder: str) -> str:
    temporary = os.path.join(folder, f".upload-{uuid.uuid4().hex}.part")
    try:
        shutil.copyfile(staged_path, temporary)
    except BaseException:
        discard(temporary)
        raise
    return temporary


def discard(path: str) -> None:
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


def publish(
    user: User, temporary: str, candidates: Iterable[str], image_hash: str
) -> LibraryCopy:
    size = os.path.getsize(temporary)
    for path in candidates:
        if _place(temporary, path):
            return LibraryCopy(path, created=True)
        if _holds(user, path, size, image_hash):
            return LibraryCopy(path, created=False)
    raise NoFreeNameError(temporary)


def discard_unheld(copy: LibraryCopy) -> None:
    held = Photo.objects.filter(
        Q(main_file__path=copy.path) | Q(files__path=copy.path)
    ).exists()
    if copy.created and not held:
        discard(copy.path)


def _holds(user: User, path: str, size: int, image_hash: str) -> bool:
    try:
        same_size = os.path.getsize(path) == size
    except OSError:
        return False
    return same_size and calculate_hash(user, path) == image_hash


def _place(temporary: str, path: str) -> bool:
    try:
        os.link(temporary, path)
    except FileExistsError:
        return False
    except OSError:
        return _reserve_and_rename(temporary, path)
    return True


def _reserve_and_rename(temporary: str, path: str) -> bool:
    try:
        open(path, "xb").close()
    except FileExistsError:
        return False
    try:
        os.replace(temporary, path)
    except BaseException:
        with contextlib.suppress(OSError):
            discard(path)
        raise
    return True
