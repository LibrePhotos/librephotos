import hashlib
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime

from django.db import connection, transaction
from django.db.models import QuerySet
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


def digest_of(photo_ids: Iterable[object]) -> str:
    listed = "\n".join(sorted(str(photo_id) for photo_id in photo_ids))
    return hashlib.sha256(listed.encode()).hexdigest()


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


def snapshot_of(photos: QuerySet[Photo], excluded: Iterable[str] = ()) -> TrashSnapshot:
    at = database_now()
    rows = list(trashed_by(photos, at).values_list("pk", "image_hash"))
    left_out = set(excluded)
    return TrashSnapshot(
        at,
        digest_of(pk for pk, _ in rows),
        sum(1 for _, image_hash in rows if image_hash not in left_out),
    )
