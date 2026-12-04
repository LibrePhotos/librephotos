from __future__ import annotations

import logging
import uuid
from collections.abc import Collection, Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING

from django.db.models import F

from api.metadata.writer import MetadataWriteError
from api.models.waiting_write import WaitingWrite
from api.photos.right_drive import on_wrong_drive

if TYPE_CHECKING:
    from api.models.photo import Photo

logger = logging.getLogger(__name__)

WAITING_WRITE_MAX_FAILURES = 5


class DriveNotConnectedError(MetadataWriteError):
    def __init__(
        self,
        path: str,
        message: str = "The drive with this photo is not connected. LibrePhotos"
        " writes it to the file when the drive is back.",
    ) -> None:
        super().__init__(path, message)


def refuse_wrong_drive(photo: Photo) -> None:
    if photo.main_file is not None and on_wrong_drive(
        photo.owner_id, photo.main_file.path
    ):
        raise DriveNotConnectedError(photo.main_file.path)


@contextmanager
def noticing_a_drive_pulled_out(photo: Photo) -> Iterator[None]:
    try:
        yield
    except DriveNotConnectedError:
        raise
    except Exception as error:
        path = photo.main_file.path if photo.main_file else ""
        if on_wrong_drive(photo.owner_id, path, look_again=True):
            raise DriveNotConnectedError(path) from error
        raise


def write_when_back(photo: Photo, field: str) -> None:
    edit = {"edit": uuid.uuid4(), "failures": 0}
    WaitingWrite.objects.update_or_create(photo_id=photo.pk, field=field, defaults=edit)


def waiting_edit(photo: Photo, field: str) -> uuid.UUID | None:
    rows = WaitingWrite.objects.filter(photo_id=photo.pk, field=field)
    return rows.values_list("edit", flat=True).first()


def end_waiting(photo: Photo, field: str, edit: uuid.UUID) -> None:
    WaitingWrite.objects.filter(photo_id=photo.pk, field=field, edit=edit).delete()


def end_waiting_unwritten(photo_ids: Collection[uuid.UUID], field: str) -> None:
    WaitingWrite.objects.filter(photo_id__in=photo_ids, field=field).delete()


def count_waiting_failure(photo: Photo, field: str, edit: uuid.UUID) -> None:
    rows = WaitingWrite.objects.filter(photo_id=photo.pk, field=field, edit=edit)
    rows.update(failures=F("failures") + 1)
    ended, _ = rows.filter(failures__gte=WAITING_WRITE_MAX_FAILURES).delete()
    if ended:
        logger.warning(
            "The %s of photo %s failed to write %s times; it is written again"
            " only after the next edit",
            field,
            photo.image_hash,
            WAITING_WRITE_MAX_FAILURES,
        )
