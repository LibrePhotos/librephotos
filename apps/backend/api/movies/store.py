from __future__ import annotations

import os
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Final

from django.db import transaction

from api.models.movie import Movie
from api.models.photo import Photo
from api.models.user import User
from api.movies import exports, files
from api.movies.document import (
    PHOTO_SECONDS,
    Clip,
    Document,
    DocumentError,
    PhotoClip,
    VideoClip,
    document_to_json,
)
from api.movies.media import describe_all
from api.movies.timeline import checked_timeline
from api.movies.trims import library_trim

PHOTO_CLIP_SECONDS: Final = 3.0
UNKNOWN_VIDEO_SECONDS: Final = 5.0


class MovieMovedOnError(Exception):
    def __init__(self, version: int) -> None:
        super().__init__(f"the movie is at version {version}")
        self.version = version


def _clip_id() -> str:
    return uuid.uuid4().hex[:12]


def _seeded_clip(photo: Photo, duration: float | None) -> Clip:
    if not photo.video:
        return PhotoClip(
            id=_clip_id(),
            photo_id=str(photo.pk),
            duration=max(PHOTO_SECONDS[0], PHOTO_CLIP_SECONDS),
            fit="fit",
            dissolve=0.0,
        )
    trim = library_trim(photo)
    start, end = trim if trim is not None else (0.0, duration or UNKNOWN_VIDEO_SECONDS)
    return VideoClip(
        id=_clip_id(),
        photo_id=str(photo.pk),
        start=start,
        end=max(end, start + 0.1),
        speed=1.0,
        volume=1.0,
        fit="fit",
        dissolve=0.0,
    )


def _owned_photos(user: User, photo_ids: Sequence[str]) -> dict[str, Photo]:
    photos = Photo.objects.owned_by(user).filter(pk__in=list(photo_ids))
    found = photos.select_related("main_file", "metadata", "edit")
    return {str(photo.pk): photo for photo in found}


def check_photos(user: User, document: Document) -> None:
    photos = _owned_photos(user, document.photo_ids())
    for index, clip in enumerate(document.clips):
        photo = photos.get(clip.photo_id)
        if photo is None:
            raise DocumentError(
                f"document.clips.{index}.photo_id",
                "No photo has this id.",
                "unknown_photo",
            )
        if photo.video != (clip.kind == "video"):
            raise DocumentError(
                f"document.clips.{index}.kind",
                f"The photo is {'a video' if photo.video else 'a photo'}.",
            )


def create_movie(
    user: User, title: str, photo_ids: Sequence[str], aspect: str
) -> Movie:
    ids = [str(uuid.UUID(str(photo_id))) for photo_id in photo_ids]
    photos = _owned_photos(user, ids)
    for index, photo_id in enumerate(ids):
        if photo_id not in photos:
            raise DocumentError(
                f"photo_ids.{index}", "No photo has this id.", "unknown_photo"
            )
    media = describe_all([photos[photo_id] for photo_id in dict.fromkeys(ids)])
    clips = tuple(
        _seeded_clip(photos[photo_id], media[photo_id].duration) for photo_id in ids
    )
    document = Document(aspect=aspect, clips=clips, titles=(), music=None)
    checked_timeline(document)
    return Movie.objects.create(
        owner=user, title=title, document=document_to_json(document)
    )


def save_movie(
    movie_id: uuid.UUID, user: User, title: str, document: Document, base_version: int
) -> Movie:
    check_photos(user, document)
    with transaction.atomic():
        movie = Movie.objects.owned_by(user).select_for_update().get(pk=movie_id)
        if movie.version != base_version:
            raise MovieMovedOnError(movie.version)
        movie.title = title
        movie.document = document_to_json(document)
        movie.version += 1
        movie.save(update_fields=["title", "document", "version", "updated_at"])
    return movie


def duplicate_movie(movie_id: uuid.UUID, user: User, title: str | None) -> Movie:
    copy_id = uuid.uuid4()
    folder = files.movie_dir(copy_id)
    try:
        with transaction.atomic():
            movie = Movie.objects.owned_by(user).select_for_update().get(pk=movie_id)
            music = files.music_path(movie.pk, movie.music_file)
            target = ""
            if music is not None and os.path.isfile(music):
                target = files.new_music_name()
                os.makedirs(folder, exist_ok=True)
                files.link_or_copy(music, os.path.join(folder, target))
            return Movie.objects.create(
                id=copy_id,
                owner=user,
                title=title or movie.title,
                document=movie.document,
                music_name=movie.music_name if target else "",
                music_file=target,
                music_duration=movie.music_duration if target else None,
            )
    except BaseException:
        files.remove_path(folder)
        raise


def delete_movie(movie_id: uuid.UUID, user: User) -> None:
    with transaction.atomic():
        movie = Movie.objects.owned_by(user).select_for_update().get(pk=movie_id)
        exports.cancel_running(movie)
        movie.delete()


@dataclass(frozen=True)
class MusicFile:
    converted: str
    name: str
    duration: float


def set_music(movie_id: uuid.UUID, user: User, music: MusicFile) -> Movie:
    target = files.new_music_name()
    path = files.music_path(movie_id, target)
    if path is None:
        raise ValueError(target)
    try:
        with transaction.atomic():
            movie = Movie.objects.owned_by(user).select_for_update().get(pk=movie_id)
            os.makedirs(files.movie_dir(movie.pk), exist_ok=True)
            old = files.music_path(movie.pk, movie.music_file)
            os.replace(music.converted, path)
            movie.music_file = target
            movie.music_name = music.name[:255]
            movie.music_duration = music.duration
            movie.save(
                update_fields=[
                    "music_file",
                    "music_name",
                    "music_duration",
                    "updated_at",
                ]
            )
            if old is not None:
                files.remove_after_commit(old)
    except BaseException:
        files.remove_path(path)
        raise
    return movie


def clear_music(movie_id: uuid.UUID, user: User) -> None:
    with transaction.atomic():
        movie = Movie.objects.owned_by(user).select_for_update().get(pk=movie_id)
        old = files.music_path(movie.pk, movie.music_file)
        movie.music_file = ""
        movie.music_name = ""
        movie.music_duration = None
        movie.save(
            update_fields=["music_file", "music_name", "music_duration", "updated_at"]
        )
        if old is not None:
            files.remove_after_commit(old)
