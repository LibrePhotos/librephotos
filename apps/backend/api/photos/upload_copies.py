import os
import shutil
import uuid
import zlib
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from typing import NamedTuple

from django.db import connection
from django.db.models import Q

from api.models.photo import Photo
from api.models.user import User
from api.photos.media_files import calculate_hash

UPLOAD_FOLDER_LOCK = 0x4C55


class LibraryCopy(NamedTuple):
    path: str
    created: bool


def folder_lock_key(folder: str) -> int:
    name = os.path.normcase(os.path.realpath(folder))
    return zlib.crc32(name.encode()) & 0x7FFFFFFF


@contextmanager
def hold_uploads(folder: str) -> Iterator[None]:
    if connection.vendor != "postgresql":
        yield
        return
    key = [UPLOAD_FOLDER_LOCK, folder_lock_key(folder)]
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_lock(%s, %s)", key)
    try:
        yield
    finally:
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_unlock(%s, %s)", key)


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
    for path in candidates:
        if _place(temporary, path):
            return LibraryCopy(path, created=True)
        if calculate_hash(user, path) == image_hash:
            return LibraryCopy(path, created=False)
    raise FileExistsError(temporary)


def discard_unheld(copy: LibraryCopy) -> None:
    held = Photo.objects.filter(
        Q(main_file__path=copy.path) | Q(files__path=copy.path)
    ).exists()
    if copy.created and not held:
        discard(copy.path)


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
        discard(path)
        raise
    return True
