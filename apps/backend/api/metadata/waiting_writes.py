from __future__ import annotations

import logging
import uuid
from collections.abc import Collection, Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING

from django.db.models import F

from api.metadata.writer import MetadataWriteError
from api.models.waiting_write import WaitingWrite
from api.photos.right_drive import (
    ANOTHER_DRIVE,
    COPIED_TO_A_NEW_DRIVE,
    DRIVE_NOT_CONNECTED,
    LOOKS_LIKE_ANOTHER_DRIVE,
    on_wrong_drive,
    wrong_drive_code,
)

if TYPE_CHECKING:
    from api.models.photo import Photo

logger = logging.getLogger(__name__)

WAITING_WRITE_MAX_FAILURES = 5


WAITS_FOR_THE_DRIVE = {
    DRIVE_NOT_CONNECTED: "The drive with this photo is not connected. LibrePhotos"
    " writes it to the file when the drive is back.",
    ANOTHER_DRIVE: f"{LOOKS_LIKE_ANOTHER_DRIVE} LibrePhotos writes it to the file"
    f" when the drive with your photos is back. {COPIED_TO_A_NEW_DRIVE}",
}


class DriveNotConnectedError(MetadataWriteError):
    def __init__(self, owner_id: int | None, path: str) -> None:
        super().__init__(path, WAITS_FOR_THE_DRIVE[wrong_drive_code(owner_id, path)])


class AfterTheWriteError(Exception):
    pass


def refuse_wrong_drive(photo: Photo) -> None:
    if photo.main_file is not None and on_wrong_drive(
        photo.owner_id, photo.main_file.path
    ):
        raise DriveNotConnectedError(photo.owner_id, photo.main_file.path)


@contextmanager
def noticing_a_drive_pulled_out(photo: Photo) -> Iterator[None]:
    try:
        yield
    except DriveNotConnectedError, AfterTheWriteError:
        raise
    except Exception as error:
        path = photo.main_file.path if photo.main_file else ""
        if on_wrong_drive(photo.owner_id, path, look_again=True):
            raise DriveNotConnectedError(photo.owner_id, path) from error
        raise


@contextmanager
def after_the_write(photo: Photo) -> Iterator[None]:
    try:
        yield
    except Exception as error:
        raise AfterTheWriteError(
            f"photo {photo.image_hash}: the file is written, the database is not"
        ) from error


def write_when_back(photo: Photo, field: str) -> None:
    edit = {"edit": uuid.uuid4(), "failures": 0}
    WaitingWrite.objects.update_or_create(photo_id=photo.pk, field=field, defaults=edit)


def waiting_write(photo: Photo, field: str) -> WaitingWrite | None:
    return WaitingWrite.objects.filter(photo_id=photo.pk, field=field).first()


def wait_again(waiting: WaitingWrite) -> None:
    WaitingWrite.objects.get_or_create(
        photo_id=waiting.photo_id,
        field=waiting.field,
        defaults={
            "pk": waiting.pk,
            "edit": waiting.edit,
            "failures": waiting.failures,
        },
    )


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
