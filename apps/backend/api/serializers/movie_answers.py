from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import asdict
from typing import Any, Final

from api.models.long_running_job import LongRunningJob
from api.models.movie import Movie
from api.models.photo import Photo
from api.models.user import User
from api.movies import exports
from api.movies.document import DocumentError, parse_document
from api.movies.media import describe_all
from api.movies.timeline import build
from api.serializers.fields import loaded_count
from api.serializers.simple import THUMBNAIL_VERSION, thumbnail_version_annotation

MAX_COVERS: Final = 4


def _photos(user: User, photo_ids: Iterable[str]) -> list[Photo]:
    return list(
        Photo.objects.owned_by(user)
        .filter(pk__in=list(dict.fromkeys(photo_ids)))
        .select_related("main_file", "metadata")
        .annotate(**{THUMBNAIL_VERSION: thumbnail_version_annotation()})
    )


def _clip_photo_ids(movie: Movie) -> list[str]:
    clips = movie.document.get("clips") if isinstance(movie.document, dict) else None
    if not isinstance(clips, list):
        return []
    return [
        str(clip["photo_id"])
        for clip in clips
        if isinstance(clip, dict) and isinstance(clip.get("photo_id"), str)
    ]


def _duration(movie: Movie) -> float:
    try:
        return build(parse_document(movie.document)).total
    except DocumentError:
        return 0.0


def _aspect(movie: Movie) -> str:
    aspect = movie.document.get("aspect") if isinstance(movie.document, dict) else None
    return aspect if isinstance(aspect, str) else "16:9"


def media_answer(user: User, photo_ids: Sequence[str]) -> dict[str, dict[str, Any]]:
    photos = _photos(user, photo_ids)
    described = describe_all(photos)
    answer = {}
    for photo in photos:
        entry = asdict(described[str(photo.pk)])
        entry["thumbnail_version"] = loaded_count(photo, THUMBNAIL_VERSION)
        answer[str(photo.pk)] = entry
    return answer


def _covers(movie: Movie, photos: dict[str, Photo]) -> list[dict[str, Any]]:
    covers = []
    for photo_id in dict.fromkeys(_clip_photo_ids(movie)):
        photo = photos.get(photo_id)
        if photo is None:
            continue
        covers.append(
            {
                "image_hash": photo.image_hash,
                "thumbnail_version": loaded_count(photo, THUMBNAIL_VERSION),
                "type": "video" if photo.video else "image",
            }
        )
        if len(covers) == MAX_COVERS:
            break
    return covers


def _summary(
    movie: Movie, photos: dict[str, Photo], job: LongRunningJob | None
) -> dict[str, Any]:
    return {
        "id": movie.pk,
        "title": movie.title,
        "aspect": _aspect(movie),
        "duration": _duration(movie),
        "clip_count": len(_clip_photo_ids(movie)),
        "covers": _covers(movie, photos),
        "version": movie.version,
        "updated_at": movie.updated_at,
        "export": asdict(exports.export_state(movie, job)),
    }


def summaries(user: User, movies: Sequence[Movie]) -> list[dict[str, Any]]:
    cover_ids = [
        photo_id
        for movie in movies
        for photo_id in list(dict.fromkeys(_clip_photo_ids(movie)))[: MAX_COVERS * 2]
    ]
    photos = {str(photo.pk): photo for photo in _photos(user, cover_ids)}
    jobs = exports.jobs_of(movies)
    return [_summary(movie, photos, jobs.get(movie.export_job_id)) for movie in movies]


def detail(user: User, movie: Movie) -> dict[str, Any]:
    photo_ids = _clip_photo_ids(movie)
    photos = {str(photo.pk): photo for photo in _photos(user, photo_ids)}
    jobs = exports.jobs_of([movie])
    answer = _summary(movie, photos, jobs.get(movie.export_job_id))
    described = describe_all(list(photos.values()))
    media = {}
    for photo_id, photo in photos.items():
        entry = asdict(described[photo_id])
        entry["thumbnail_version"] = loaded_count(photo, THUMBNAIL_VERSION)
        media[photo_id] = entry
    music = None
    if movie.music_file and movie.music_duration is not None:
        music = {"name": movie.music_name, "duration": movie.music_duration}
    return {**answer, "document": movie.document, "media": media, "music_file": music}
