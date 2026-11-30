from __future__ import annotations

import os
import socket
import uuid
from collections.abc import Collection, Mapping
from dataclasses import dataclass, field
from datetime import timedelta
from typing import TYPE_CHECKING

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from api.models.pending_move import PendingMove, PendingMoveFile

if TYPE_CHECKING:
    from api.models.photo import Photo

MOVE_LEASE = timedelta(minutes=10)


class MoveStillPendingError(Exception):
    pass


@dataclass(frozen=True)
class Journal:
    pk: int
    holder: uuid.UUID
    plan: dict[str, str]
    staging: dict[str, str] = field(default_factory=dict)
    indexed: frozenset[str] = frozenset()

    def renew(self) -> bool:
        return bool(
            PendingMove.objects.filter(pk=self.pk, holder=self.holder).update(
                held_until=timezone.now() + MOVE_LEASE
            )
        )

    def end(self) -> bool:
        deleted, _ = PendingMove.objects.filter(pk=self.pk, holder=self.holder).delete()
        return bool(deleted)


def this_host() -> str:
    return socket.gethostname()[:255]


def staging_name(dest: str) -> str:
    return os.path.join(os.path.dirname(dest), f".move-{uuid.uuid4().hex}.part")


def staging_back(source: str, staging: str) -> str:
    return os.path.join(os.path.dirname(source), os.path.basename(staging))


def begin(photo: Photo, plan: Mapping[str, str], indexed: Collection[str]) -> Journal:
    holder = uuid.uuid4()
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
        raise MoveStillPendingError(photo.image_hash) from error
    return Journal(pending.pk, holder, dict(plan), staging, frozenset(indexed))


def abandoned(at_start: bool) -> list[int]:
    return list(
        PendingMove.objects.filter(_free(at_start))
        .order_by("pk")
        .values_list("pk", flat=True)
    )


def take_over(pending_id: int, at_start: bool) -> Journal | None:
    holder = uuid.uuid4()
    taken = PendingMove.objects.filter(_free(at_start), pk=pending_id).update(
        holder=holder,
        holder_host=this_host(),
        held_until=timezone.now() + MOVE_LEASE,
    )
    if not taken:
        return None
    pending = PendingMove.objects.get(pk=pending_id)
    files = list(pending.files.order_by("pk"))
    return Journal(
        pending_id,
        holder,
        {file.source: file.dest for file in files},
        {file.source: file.staging for file in files},
        frozenset(pending.indexed),
    )


def is_destination(path: str) -> bool:
    return PendingMoveFile.objects.filter(dest=path).exists()


def _free(at_start: bool) -> Q:
    expired = Q(held_until__lt=timezone.now())
    return (expired | Q(holder_host=this_host())) if at_start else expired
