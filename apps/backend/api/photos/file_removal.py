from __future__ import annotations

import logging
import os
from datetime import timedelta
from functools import partial

from django.conf import settings
from django.db import models, transaction
from django.db.models.signals import post_delete
from django.utils import timezone

from api.editing.files import preview_path, remove_edit_files, rendition_path
from api.models.derived_file_removal import DerivedFileRemoval
from api.models.face import Face
from api.models.file import File
from api.models.photo import Photo
from api.models.photo_edit import PhotoEdit
from api.models.thumbnail import Thumbnail, thumbnail_file_paths
from api.photos.file_cleanup import delete_thumbnail_files
from api.video import transcode_cache

logger = logging.getLogger(__name__)

REPLAY_AFTER = timedelta(minutes=10)
RETRY_AFTER = timedelta(days=1)
REPLAY_FUNC = "api.photos.file_removal.replay_file_removals"


def remove_files_named_after(image_hash: str, using: str | None = None) -> None:
    _record(DerivedFileRemoval(image_hash=image_hash), using)


def remove_file(path: str, using: str | None = None) -> None:
    try:
        status = os.stat(path)
    except OSError:
        return
    removal = DerivedFileRemoval(
        path=_below_media_root(path),
        size=status.st_size,
        mtime_ns=status.st_mtime_ns,
    )
    _record(removal, using)


def _record(removal: DerivedFileRemoval, using: str | None) -> None:
    removal.replay_at = timezone.now() + REPLAY_AFTER
    removal.save(using=using)
    transaction.on_commit(partial(settle_removal, removal.pk), using=using, robust=True)


def _below_media_root(path: str) -> str:
    root = os.path.abspath(settings.MEDIA_ROOT) + os.sep
    absolute = os.path.abspath(path)
    return absolute.removeprefix(root).replace(os.sep, "/")


def replay_file_removals() -> int:
    due = DerivedFileRemoval.objects.filter(replay_at__lte=timezone.now())
    settled = 0
    for pk in list(due.order_by("pk").values_list("pk", flat=True)):
        try:
            settled += settle_removal(pk, replay=True)
        except Exception:
            logger.exception("could not replay the file removal %s", pk)
    if settled:
        logger.info("replayed %s interrupted file removals", settled)
    return settled


def settle_removal(pk: int, replay: bool = False) -> bool:
    removal = DerivedFileRemoval.objects.filter(pk=pk).first()
    if removal is None:
        return False
    if removal.image_hash:
        gone = _remove_named_after(removal.image_hash)
    else:
        gone = _remove_recorded_file(removal, replay)
    if gone:
        removal.delete()
        return True
    logger.warning("file removal %s is tried again in a day", pk)
    DerivedFileRemoval.objects.filter(pk=pk).update(
        replay_at=timezone.now() + RETRY_AFTER
    )
    return False


def _remove_named_after(image_hash: str) -> bool:
    edits_gone = _remove_unless_edited(image_hash)
    if not Photo.objects.filter(image_hash=image_hash, removed=False).exists():
        transcode_cache.discard(image_hash)
    return _remove_unused_thumbnails(image_hash) and edits_gone


def lock_shown_edits(image_hash: str) -> models.QuerySet[PhotoEdit]:
    edits = PhotoEdit.objects.filter(photo__image_hash=image_hash)
    list(edits.select_for_update(of=("self",)).order_by("pk"))
    photos = Photo.objects.select_for_update().filter(image_hash=image_hash)
    list(photos.order_by("pk").values_list("pk", flat=True))
    return edits.exclude(rendition=PhotoEdit.Rendition.NONE)


def _remove_unless_edited(image_hash: str) -> bool:
    files = (rendition_path(image_hash), preview_path(image_hash))
    if not any(os.path.exists(path) for path in files):
        return True
    with transaction.atomic():
        if lock_shown_edits(image_hash).exists():
            return True
        remove_edit_files(image_hash)
    return not any(os.path.exists(path) for path in files)


def _remove_unused_thumbnails(image_hash: str) -> bool:
    paths = thumbnail_file_paths(image_hash)
    if _thumbnails_in_use(image_hash, paths):
        if not os.path.exists(paths[0]):
            _render_again_if_taken(image_hash)
        return True
    delete_thumbnail_files(image_hash)
    _render_again_if_taken(image_hash)
    return not any(os.path.exists(path) for path in paths)


def _thumbnails_in_use(image_hash: str, paths: list[str]) -> bool:
    if Photo.objects.filter(image_hash=image_hash).exists():
        return True
    names = [name for path in paths for name in _stored_names(path)]
    return Thumbnail.objects.filter(
        models.Q(thumbnail_big__in=names) | models.Q(square_thumbnail__in=names)
    ).exists()


def _stored_names(path: str) -> set[str]:
    name = _below_media_root(path)
    return {name, name.replace("/", os.sep)}


def _render_again_if_taken(image_hash: str) -> None:
    from api.thumbnails.render import request_thumbnails

    taken = Photo.objects.filter(image_hash=image_hash, removed=False)
    for pk in taken.filter(thumbnail__isnull=False).values_list("pk", flat=True):
        with transaction.atomic():
            photo = Photo.objects.select_for_update().filter(pk=pk).first()
            if photo is not None:
                request_thumbnails(photo, pk)


def _remove_recorded_file(removal: DerivedFileRemoval, replay: bool) -> bool:
    path = os.path.join(settings.MEDIA_ROOT, removal.path)
    try:
        status = os.stat(path)
        recorded = (removal.size, removal.mtime_ns)
        if (status.st_size, status.st_mtime_ns) != recorded:
            return True
        if replay and _in_use(path):
            return True
        os.remove(path)
    except FileNotFoundError:
        return True
    except OSError:
        logger.warning("could not remove the file of removal %s", removal.pk)
        return False
    return True


def _in_use(path: str) -> bool:
    paths = {path, os.path.normpath(path)}
    return (
        Face.objects.filter(image__in=_stored_names(path)).exists()
        or File.objects.filter(path__in=paths).exists()
    )


def remove_crop_of_deleted_face(
    sender: type[Face], instance: Face, using: str, **kwargs: object
) -> None:
    if instance.image:
        remove_file(instance.image.path, using)


def remove_files_of_deleted_thumbnail(
    sender: type[Thumbnail], instance: Thumbnail, using: str, **kwargs: object
) -> None:
    fields = (instance.thumbnail_big, instance.square_thumbnail)
    names = [os.path.basename(field.name) for field in fields if field and field.name]
    for image_hash in {os.path.splitext(name)[0] for name in names}:
        remove_files_named_after(image_hash, using)


def remove_files_of_deleted_edit(
    sender: type[PhotoEdit], instance: PhotoEdit, using: str, **kwargs: object
) -> None:
    photo = Photo.objects.using(using).filter(pk=instance.photo_id)
    image_hash = photo.values_list("image_hash", flat=True).first()
    if image_hash is not None:
        remove_files_named_after(image_hash, using)


def register() -> None:
    post_delete.connect(
        remove_crop_of_deleted_face,
        sender=Face,
        dispatch_uid="api.photos.file_removal.remove_crop_of_deleted_face",
    )
    post_delete.connect(
        remove_files_of_deleted_thumbnail,
        sender=Thumbnail,
        dispatch_uid="api.photos.file_removal.remove_files_of_deleted_thumbnail",
    )
    post_delete.connect(
        remove_files_of_deleted_edit,
        sender=PhotoEdit,
        dispatch_uid="api.photos.file_removal.remove_files_of_deleted_edit",
    )
