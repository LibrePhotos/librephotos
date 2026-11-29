import os
import shutil
import uuid
from collections.abc import Sequence
from typing import NamedTuple

from django.db.models import Q

from api.models.photo import Photo
from api.models.user import User
from api.photos.media_files import calculate_hash


class LibraryCopy(NamedTuple):
    path: str
    created: bool


def hold_uploads(user: User) -> None:
    list(User.objects.select_for_update().filter(pk=user.pk).values_list("pk"))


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
    user: User, temporary: str, candidates: Sequence[str], image_hash: str
) -> LibraryCopy | None:
    for path in candidates:
        if _place(temporary, path):
            return LibraryCopy(path, created=True)
        if calculate_hash(user, path) == image_hash:
            return LibraryCopy(path, created=False)
    return None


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
        return _copy_exclusively(temporary, path)
    return True


def _copy_exclusively(temporary: str, path: str) -> bool:
    try:
        target = open(path, "xb")
    except FileExistsError:
        return False
    try:
        with target, open(temporary, "rb") as source:
            shutil.copyfileobj(source, target)
    except BaseException:
        discard(path)
        raise
    return True
