from __future__ import annotations

from uuid import UUID

from django.db import transaction
from django.db.models import QuerySet

from api.models.duplicate import Duplicate
from api.models.photo import Photo
from api.models.photo_stack import PhotoStack


class _StacksChangedError(Exception):
    pass


def lock_stacks(
    stacks: QuerySet[PhotoStack],
    photos: QuerySet[Photo] | None = None,
    no_key: bool = True,
    groups: QuerySet[Duplicate] | None = None,
) -> list[PhotoStack]:
    while True:
        try:
            with transaction.atomic():
                return _lock_members_then_stacks(
                    stacks,
                    Photo.objects.none() if photos is None else photos,
                    no_key,
                    groups,
                )
        except _StacksChangedError:
            continue


def _lock_members_then_stacks(
    stacks: QuerySet[PhotoStack],
    photos: QuerySet[Photo],
    no_key: bool,
    groups: QuerySet[Duplicate] | None,
) -> list[PhotoStack]:
    members = Photo.stacks.through.objects.filter(photostack__in=stacks.values("pk"))
    either = photos.order_by().values("pk").union(members.values("photo"))
    rows = Photo.objects.select_for_update(no_key=no_key).filter(pk__in=either)
    locked_photos = set(rows.order_by("pk").values_list("pk", flat=True))
    found = PhotoStack.objects.select_for_update().filter(pk__in=stacks.values("pk"))
    locked = list(found.order_by("pk"))
    if groups is not None:
        list(groups.select_for_update().order_by("pk").values_list("pk"))
    if _ids(stacks) != {stack.pk for stack in locked} or not (
        _ids(photos) | set(members.values_list("photo", flat=True)) <= locked_photos
    ):
        raise _StacksChangedError
    return locked


def _ids(rows: QuerySet[Photo] | QuerySet[PhotoStack]) -> set[UUID]:
    return set(rows.order_by().values_list("pk", flat=True))
