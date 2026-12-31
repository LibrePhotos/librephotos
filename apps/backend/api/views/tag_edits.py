import uuid
from collections import defaultdict
from collections.abc import Callable, Iterable, Sequence
from typing import Any

from django.db.models import Q, QuerySet
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.request import Request

from api.accounts.user_locks import lock_account
from api.drf.request_user import request_user
from api.models import Photo, Tag
from api.models.tag_tree import TagTree
from api.models.user import User
from api.photos.selection import build_photo_queryset
from api.serializers.tag import TAG_INSIDE_ITSELF, UNKNOWN_TAG
from api.views.photos import _get_photo_filter_kwargs

PHOTO_LINK_BATCH_SIZE = 2000

Photos = list[Photo] | QuerySet[Photo]


def resolve_photos(request: Request, data: dict[str, Any]) -> Photos:
    if data["select_all"]:
        photos = build_photo_queryset(request_user(request), data["query"])
        excluded_hashes = data["excluded_hashes"] or []
        if excluded_hashes:
            photos = photos.exclude(image_hash__in=excluded_hashes)
        return photos

    identifiers = data.get("photos")
    if not identifiers:
        raise ValidationError("No photos provided")
    return owned_photos(request, identifiers)


def owned_photos(request: Request, identifiers: list[str]) -> list[Photo]:
    ids = set()
    hashes = set()
    for identifier in identifiers:
        filter_kwargs = _get_photo_filter_kwargs(str(identifier))
        if "pk" in filter_kwargs:
            ids.add(str(uuid.UUID(filter_kwargs["pk"])))
        else:
            hashes.add(filter_kwargs["image_hash"])

    photos = list(
        Photo.objects.owned_by(request_user(request)).filter(
            Q(pk__in=ids) | Q(image_hash__in=hashes)
        )
    )
    resolved = {str(photo.pk) for photo in photos}
    resolved.update(photo.image_hash for photo in photos)
    if not (ids | hashes) <= resolved:
        raise NotFound("Unknown photo")

    return photos


def link_photos(
    relation_method: Callable[..., None], photos: Photos
) -> list[uuid.UUID]:
    if isinstance(photos, list):
        return in_batches(relation_method, [photo.pk for photo in photos])
    return in_batches(
        relation_method,
        photos.values_list("pk", flat=True).iterator(chunk_size=PHOTO_LINK_BATCH_SIZE),
    )


def in_batches(
    relation_method: Callable[..., None], pks: Iterable[uuid.UUID]
) -> list[uuid.UUID]:
    linked: list[uuid.UUID] = []
    batch: list[uuid.UUID] = []
    for pk in pks:
        batch.append(pk)
        if len(batch) == PHOTO_LINK_BATCH_SIZE:
            relation_method(*batch)
            linked.extend(batch)
            batch = []
    if batch:
        relation_method(*batch)
        linked.extend(batch)
    return linked


def unlink_photos(tags: Sequence[Tag], photos: Photos) -> dict[Tag, list[uuid.UUID]]:
    links = Tag.photos.through.objects.filter(tag_id__in=[tag.pk for tag in tags])
    if isinstance(photos, list):
        links = links.filter(photo_id__in=[photo.pk for photo in photos])
    else:
        links = links.filter(photo__in=photos)
    linked: defaultdict[int, list[uuid.UUID]] = defaultdict(list)
    pairs = links.values_list("tag_id", "photo_id")
    for tag_id, photo_id in pairs.iterator(chunk_size=PHOTO_LINK_BATCH_SIZE):
        linked[tag_id].append(photo_id)
    return {
        tag: in_batches(tag.photos.remove, linked[tag.pk])
        for tag in tags
        if linked[tag.pk]
    }


def check_parent(user: User, pk: int | None, parent: Tag | None) -> None:
    lock_account(user)
    if parent is None:
        return
    tree = TagTree.of(user)
    if parent.pk not in tree:
        raise ValidationError({"parent": [UNKNOWN_TAG]}, code="does_not_exist")
    if pk is not None and parent.pk in tree.subtree(pk):
        raise ValidationError({"parent": [TAG_INSIDE_ITSELF]})
