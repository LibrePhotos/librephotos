import hashlib
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime

from django.db import connection, transaction
from django.db.models import Count, QuerySet, StringAgg, TextField, Value
from django.db.models.functions import Cast, Collate
from rest_framework.fields import DateTimeField

from api.models import Photo
from api.models.photo import database_now


@dataclass(frozen=True)
class TrashSnapshot:
    at: datetime
    digest: str
    count: int

    @property
    def at_text(self) -> str:
        return str(DateTimeField().to_representation(self.at))


def _digest(listed: str) -> str:
    return hashlib.sha256(listed.encode()).hexdigest()


def digest_of(photo_ids: Iterable[object]) -> str:
    return _digest("\n".join(sorted(str(photo_id) for photo_id in photo_ids)))


def trashed_by(photos: QuerySet[Photo], at: datetime) -> QuerySet[Photo]:
    return photos.filter(trashed_at__lte=at)


@contextmanager
def one_read() -> Iterator[None]:
    outermost = not connection.in_atomic_block
    with transaction.atomic():
        if outermost and connection.vendor == "postgresql":
            with connection.cursor() as cursor:
                cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        yield


def _digest_and_count(photos: QuerySet[Photo]) -> tuple[str, int]:
    if connection.vendor != "postgresql":
        photo_ids = list(photos.values_list("pk", flat=True))
        return digest_of(photo_ids), len(photo_ids)
    photo_id = Cast("pk", output_field=TextField())
    found = photos.aggregate(
        listed=StringAgg(photo_id, Value("\n"), order_by=Collate(photo_id, "C")),
        count=Count("pk"),
    )
    return _digest(found["listed"] or ""), int(found["count"])


def snapshot_of(photos: QuerySet[Photo], excluded: Iterable[str] = ()) -> TrashSnapshot:
    at = database_now()
    trashed = trashed_by(photos, at)
    digest, count = _digest_and_count(trashed)
    left_out = set(excluded)
    if left_out:
        count = trashed.exclude(image_hash__in=left_out).count()
    return TrashSnapshot(at, digest, count)
