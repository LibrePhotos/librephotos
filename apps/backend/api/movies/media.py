from __future__ import annotations

import os
from collections.abc import Iterable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from typing import Final

from django.db.models import QuerySet

from api.faces.video_faces import video_seconds
from api.models.photo import Photo
from api.models.user import User
from api.movies.probe import Probed, cached_probe
from api.movies.trims import library_trim
from api.photos.right_drive import on_wrong_drive
from api.video.playback import playback_type

PROBE_WORKERS: Final = 4


@dataclass(frozen=True)
class MediaInfo:
    image_hash: str
    type: str
    duration: float | None
    width: int | None
    height: int | None
    has_audio: bool
    playback_type: str | None
    trim_start: float | None
    trim_end: float | None
    available: bool
    name: str
    taken_at: datetime | None


def owned_photos(user: User, photo_ids: Iterable[str]) -> QuerySet[Photo]:
    photos = Photo.objects.owned_by(user).filter(pk__in=list(dict.fromkeys(photo_ids)))
    return photos.select_related("main_file", "metadata", "thumbnail", "edit")


def owned_photo_map(user: User, photo_ids: Iterable[str]) -> dict[str, Photo]:
    return {str(photo.pk): photo for photo in owned_photos(user, photo_ids)}


def file_path(photo: Photo) -> str | None:
    main_file = photo.main_file
    if main_file is None or not main_file.path:
        return None
    return main_file.path


def display_name(photo: Photo) -> str:
    path = file_path(photo)
    if path is None:
        return ""
    return os.path.splitext(os.path.basename(path))[0]


def is_available(photo: Photo) -> bool:
    if photo.removed or photo.in_trashcan:
        return False
    path = file_path(photo)
    if path is None or not os.path.isfile(path):
        return False
    return not on_wrong_drive(photo.owner_id, path)


def _probe(photo: Photo) -> Probed | None:
    path = file_path(photo)
    main_file = photo.main_file
    if not photo.video or path is None or main_file is None or not os.path.isfile(path):
        return None
    return cached_probe(path, main_file.hash)


def _size(photo: Photo, probed: Probed | None) -> tuple[int | None, int | None]:
    metadata = getattr(photo, "metadata", None)
    width = getattr(metadata, "width", None)
    height = getattr(metadata, "height", None)
    if (width is None or height is None) and probed is not None:
        return probed.width, probed.height
    return width, height


def describe(photo: Photo, probed: Probed | None) -> MediaInfo:
    width, height = _size(photo, probed)
    duration = None
    if photo.video:
        duration = video_seconds(photo.video_length)
        if duration is None and probed is not None:
            duration = probed.duration
    trim = library_trim(photo) if photo.video else None
    return MediaInfo(
        image_hash=photo.image_hash,
        type="video" if photo.video else "image",
        duration=duration,
        width=width,
        height=height,
        has_audio=bool(probed and probed.has_audio),
        playback_type=playback_type(photo),
        trim_start=trim[0] if trim else None,
        trim_end=trim[1] if trim else None,
        available=is_available(photo),
        name=display_name(photo),
        taken_at=photo.exif_timestamp,
    )


def describe_all(photos: Sequence[Photo]) -> dict[str, MediaInfo]:
    videos = [photo for photo in photos if photo.video]
    probes: dict[str, Probed | None] = {}
    if videos:
        with ThreadPoolExecutor(max_workers=PROBE_WORKERS) as pool:
            for photo, probed in zip(videos, pool.map(_probe, videos), strict=True):
                probes[str(photo.pk)] = probed
    return {
        str(photo.pk): describe(photo, probes.get(str(photo.pk))) for photo in photos
    }
