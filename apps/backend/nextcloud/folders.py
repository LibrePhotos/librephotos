import os
from collections.abc import Iterator
from itertools import count

from django.db import transaction

from api.accounts.library_lock import hold_library_folders
from api.models import File, FileCopy, NextcloudFolder, User
from api.photos.paths import folder_path_q, nextcloud_media_root


def folder_of(user: User) -> str:
    with transaction.atomic():
        hold_library_folders()
        folder = NextcloudFolder.objects.filter(user=user).first()
        if folder is None:
            folder = NextcloudFolder.objects.create(user=user, name=_new_folder(user))
    return os.path.join(nextcloud_media_root(), folder.name)


def _new_folder(user: User) -> str:
    root = nextcloud_media_root()
    os.makedirs(root, exist_ok=True)
    return next(
        name
        for name in _names(user)
        if _never_used(name) and _made(os.path.join(root, name), root)
    )


def _names(user: User) -> Iterator[str]:
    yield user.username
    yield f"{user.username}~{user.pk}"
    for number in count(2):
        yield f"{user.username}~{user.pk}-{number}"


def _never_used(name: str) -> bool:
    if NextcloudFolder.objects.filter(name__iexact=name).exists():
        return False
    below = folder_path_q("path", os.path.join(nextcloud_media_root(), name))
    return not any(model.objects.filter(below).exists() for model in (File, FileCopy))


def _made(path: str, root: str) -> bool:
    if os.path.dirname(os.path.normpath(path)) != os.path.normpath(root):
        return False
    try:
        os.mkdir(path)
    except FileExistsError:
        return False
    return True
