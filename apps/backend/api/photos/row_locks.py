from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from api.models import Photo, PhotoEdit


def lock_photos(photo_ids: Iterable[UUID], no_key: bool = False) -> list[UUID]:
    locked = Photo.objects.select_for_update(no_key=no_key)
    rows = locked.filter(pk__in=list(photo_ids)).order_by("pk")
    return list(rows.values_list("pk", flat=True))


def lock_photos_of_faces(face_ids: Iterable[int]) -> None:
    photos = Photo.objects.filter(faces__in=list(face_ids))
    lock_photos(photos.values_list("pk", flat=True).distinct(), no_key=True)


def lock_edits_and_photos(photo_ids: Iterable[UUID]) -> list[UUID]:
    ids = list(photo_ids)
    list(PhotoEdit.objects.select_for_update().filter(pk__in=ids).order_by("pk"))
    return lock_photos(ids)
