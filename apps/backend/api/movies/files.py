from __future__ import annotations

import logging
import os
import shutil
import uuid
from functools import partial

from django.conf import settings
from django.db import transaction
from django.db.models.signals import post_delete

from api.models.movie import Movie

logger = logging.getLogger(__name__)

MUSIC_PREFIX = "music-"
MUSIC_SUFFIX = ".m4a"


def movies_root() -> str:
    return os.path.join(settings.MEDIA_ROOT, "movies")


def movie_dir(movie_id: uuid.UUID | str) -> str:
    return os.path.join(movies_root(), str(uuid.UUID(str(movie_id))))


def export_dir(movie_id: uuid.UUID | str, job_id: str) -> str:
    return os.path.join(movie_dir(movie_id), "exports", str(uuid.UUID(job_id)))


def new_music_name() -> str:
    return f"{MUSIC_PREFIX}{uuid.uuid4().hex}{MUSIC_SUFFIX}"


def is_music_name(name: str) -> bool:
    stem = name.removeprefix(MUSIC_PREFIX).removesuffix(MUSIC_SUFFIX)
    return (
        name.startswith(MUSIC_PREFIX)
        and name.endswith(MUSIC_SUFFIX)
        and len(stem) == 32
        and all(char in "0123456789abcdef" for char in stem)
    )


def music_path(movie_id: uuid.UUID | str, name: str) -> str | None:
    if not is_music_name(name):
        return None
    return os.path.join(movie_dir(movie_id), name)


def remove_path(path: str) -> None:
    try:
        if os.path.isdir(path):
            shutil.rmtree(path)
        else:
            os.remove(path)
    except FileNotFoundError:
        return
    except OSError:
        logger.warning("could not remove %s", path, exc_info=True)


def link_or_copy(source: str, target: str) -> None:
    try:
        os.link(source, target)
    except OSError:
        shutil.copyfile(source, target)


def remove_after_commit(path: str) -> None:
    transaction.on_commit(partial(remove_path, path), robust=True)


def remove_files_of_deleted_movie(
    sender: type[Movie], instance: Movie, using: str, **kwargs: object
) -> None:
    transaction.on_commit(
        partial(remove_path, movie_dir(instance.pk)), using=using, robust=True
    )


def register() -> None:
    post_delete.connect(
        remove_files_of_deleted_movie,
        sender=Movie,
        dispatch_uid="api.movies.files.remove_files_of_deleted_movie",
    )
