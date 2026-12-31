from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Iterator, Mapping
from dataclasses import dataclass
from itertools import batched
from typing import TYPE_CHECKING, NamedTuple

from django.db.models import F, Q, QuerySet, Window
from django.db.models.functions import RowNumber

from api.lazy_import import LazyModule
from api.models.cluster import Cluster, unit_length
from api.models.face import Face, FaceQuerySet
from api.models.person import Person
from api.models.user import User

if TYPE_CHECKING:
    import numpy as np
    import numpy.typing as npt

    type Matrix = npt.NDArray[np.float32]
else:
    np = LazyModule("numpy")

FACES_PER_PERSON = 32
PEOPLE_PER_READ = 200
GROUPS_PER_READ = 1000


class VectorSpace(NamedTuple):
    model: str
    length: int


@dataclass(frozen=True)
class NamedVectors:
    ids: list[int]
    matrix: Matrix

    def without(self, gone: set[int]) -> NamedVectors:
        kept = [row for row, pk in enumerate(self.ids) if pk not in gone]
        return NamedVectors([self.ids[row] for row in kept], self.matrix[kept])


type VectorsBySpace = dict[VectorSpace, NamedVectors]


def stacked(vectors: Iterable[tuple[VectorSpace, int, str]]) -> VectorsBySpace:
    ids: dict[VectorSpace, list[int]] = defaultdict(list)
    rows: dict[VectorSpace, list[Matrix]] = defaultdict(list)
    for space, pk, encoding in vectors:
        ids[space].append(pk)
        rows[space].append(unit_vector(encoding))
    return {space: NamedVectors(ids[space], np.stack(rows[space])) for space in ids}


def unit_vector(encoding: str) -> Matrix:
    return unit_length(np.frombuffer(bytes.fromhex(encoding))).astype(np.float32)


def space_of(model: str, encoding: str) -> VectorSpace:
    return VectorSpace(model, len(encoding))


def person_means(
    faces: FaceQuerySet, person_ids: Iterable[int], at_least: int = 1
) -> VectorsBySpace:
    ids: dict[VectorSpace, list[int]] = defaultdict(list)
    means: dict[VectorSpace, list[Matrix]] = defaultdict(list)
    for chunk in batched(person_ids, PEOPLE_PER_READ, strict=False):
        for (space, person_id), vectors in _newest_vectors(faces, chunk).items():
            if len(vectors) >= at_least:
                mean = unit_length(np.mean(vectors, axis=0)).astype(np.float32)
                ids[space].append(person_id)
                means[space].append(mean)
    return {space: NamedVectors(ids[space], np.stack(means[space])) for space in ids}


def _newest_vectors(
    faces: FaceQuerySet, person_ids: Iterable[int]
) -> Mapping[tuple[VectorSpace, int], list[Matrix]]:
    place = Window(
        RowNumber(),
        partition_by=[F("person_id"), F("encoded_by")],
        order_by=F("id").desc(),
    )
    newest = (
        faces.for_recognition()
        .filter(person__in=list(person_ids))
        .annotate(place=place)
        .filter(place__lte=FACES_PER_PERSON)
        .order_by()
        .values("id")
    )
    vectors: dict[tuple[VectorSpace, int], list[Matrix]] = defaultdict(list)
    rows = Face.objects.filter(pk__in=newest, person__isnull=False).order_by("pk")
    for person_id, model, encoding in rows.values_list(
        "person_id", "encoded_by", "encoding"
    ):
        if person_id is not None:
            key = space_of(model, encoding), person_id
            vectors[key].append(unit_vector(encoding))
    return vectors


def unnamed_group_means(user: User) -> Iterator[VectorsBySpace]:
    unnamed = Face.objects.owned_by(user).for_recognition().filter(person=None)
    for groups in batched(_unnamed_groups(user), GROUPS_PER_READ, strict=False):
        models = _models_of(unnamed.filter(cluster__in=groups))
        means = Cluster.objects.filter(pk__in=models).values_list(
            "pk", "mean_face_encoding"
        )
        yield stacked(
            (space_of(models[pk], encoding), pk, encoding)
            for pk, encoding in means.order_by("pk")
        )


def _unnamed_groups(user: User) -> Iterator[int]:
    groups = Cluster.objects.owned_by(user).filter(in_unnamed_group_q())
    return groups.order_by("pk").values_list("pk", flat=True).iterator()


def in_unnamed_group_q(through: str = "") -> Q:
    return Q(**{f"{through}person__kind": Person.KIND_CLUSTER})


def _models_of(faces: QuerySet[Face]) -> dict[int, str]:
    models: dict[int, set[str]] = defaultdict(set)
    used = faces.order_by().values_list("cluster", "encoded_by").distinct()
    for cluster_id, model in used:
        if cluster_id is not None:
            models[cluster_id].add(model)
    return {pk: next(iter(found)) for pk, found in models.items() if len(found) == 1}
