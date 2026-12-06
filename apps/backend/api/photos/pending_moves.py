from __future__ import annotations

import os
import socket
import uuid
from collections.abc import Callable, Collection, Mapping
from dataclasses import dataclass, field
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from api.metadata.file_claim import release_file, renew_file, take_over_file
from api.models.pending_move import PendingMove, PendingMoveFile
from api.models.photo import Photo
from api.photos.no_replace import NotHeldError, placeholder_identity

MOVE_LEASE = timedelta(minutes=10)


class MoveStillPendingError(Exception):
    pass


class DestinationPendingError(Exception):
    pass


@dataclass(frozen=True)
class Journal:
    pk: int
    photo: Photo
    holder: uuid.UUID
    plan: dict[str, str]
    staging: dict[str, str] = field(default_factory=dict)
    indexed: frozenset[str] = frozenset()
    placeholders: dict[str, dict[str, object]] = field(default_factory=dict)

    def renew(self) -> bool:
        renewed = PendingMove.objects.filter(pk=self.pk, holder=self.holder).update(
            held_until=timezone.now() + MOVE_LEASE
        )
        return bool(renewed) and renew_file(self.photo, self.holder, MOVE_LEASE)

    def noting(self, source: str) -> Callable[[str, os.stat_result], None]:
        def note(path: str, status: os.stat_result) -> None:
            identity = placeholder_identity(path, status)
            noted = PendingMoveFile.objects.filter(
                move__pk=self.pk, move__holder=self.holder, source=source
            ).update(placeholder=identity)
            if not noted:
                raise NotHeldError(path)
            self.placeholders[source] = identity

        return note

    def end(self) -> bool:
        deleted, _ = PendingMove.objects.filter(pk=self.pk, holder=self.holder).delete()
        return bool(deleted) and release_file(self.photo, self.holder)


def this_host() -> str:
    return socket.gethostname()[:255]


def staging_name(dest: str) -> str:
    return os.path.join(os.path.dirname(dest), f".move-{uuid.uuid4().hex}.part")


def staging_back(source: str, staging: str) -> str:
    return os.path.join(os.path.dirname(source), os.path.basename(staging))


def begin(
    photo: Photo,
    plan: Mapping[str, str],
    indexed: Collection[str],
    holder: uuid.UUID,
) -> Journal:
    staging = {source: staging_name(dest) for source, dest in plan.items()}
    try:
        with transaction.atomic():
            pending = PendingMove.objects.create(
                photo=photo,
                indexed=sorted(indexed),
                holder=holder,
                holder_host=this_host(),
                held_until=timezone.now() + MOVE_LEASE,
            )
            PendingMoveFile.objects.bulk_create(
                PendingMoveFile(
                    move=pending, source=source, dest=dest, staging=staging[source]
                )
                for source, dest in plan.items()
            )
    except IntegrityError as error:
        if PendingMove.objects.filter(photo=photo).exists():
            raise MoveStillPendingError(photo.image_hash) from error
        raise DestinationPendingError(photo.image_hash) from error
    return Journal(pending.pk, photo, holder, dict(plan), staging, frozenset(indexed))


def holds(holder: uuid.UUID) -> bool:
    return PendingMove.objects.filter(holder=holder).exists()


def abandoned(at_start: bool) -> list[int]:
    return list(
        PendingMove.objects.filter(_free(at_start))
        .order_by("pk")
        .values_list("pk", flat=True)
    )


def take_over(pending_id: int, at_start: bool) -> Journal | None:
    holder = uuid.uuid4()
    with transaction.atomic():
        pending = (
            PendingMove.objects.filter(_free(at_start), pk=pending_id)
            .select_related("photo")
            .first()
        )
        if pending is None:
            return None
        taken = PendingMove.objects.filter(
            _free(at_start), pk=pending_id, holder=pending.holder
        ).update(
            holder=holder,
            holder_host=this_host(),
            held_until=timezone.now() + MOVE_LEASE,
        )
        if not taken or not take_over_file(
            pending.photo, pending.holder, holder, MOVE_LEASE
        ):
            transaction.set_rollback(True)
            return None
    files = list(pending.files.order_by("pk"))
    return Journal(
        pending_id,
        pending.photo,
        holder,
        {file.source: file.dest for file in files},
        {file.source: file.staging for file in files},
        frozenset(pending.indexed),
        {file.source: file.placeholder for file in files if file.placeholder},
    )


def is_destination(path: str) -> bool:
    return PendingMoveFile.objects.filter(dest=path).exists()


def _free(at_start: bool) -> Q:
    expired = Q(held_until__lt=timezone.now())
    return (expired | Q(holder_host=this_host())) if at_start else expired
