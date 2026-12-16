from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Collection, Iterable, Mapping
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from django.db.models import Count, F, Q, QuerySet, Subquery, Window
from django.db.models.expressions import OuterRef
from django.db.models.functions import RowNumber

from api.faces.similarity import MAX_CHAINED_GROUPS, person_centroids
from api.lazy_import import LazyModule
from api.models.cluster import unit_length
from api.models.different_people import DifferentPeople, ordered_pair
from api.models.face import Face, face_photo_shown_q
from api.models.person import Person
from api.models.user import User

if TYPE_CHECKING:
    import numpy as np
    import numpy.typing as npt
    from numpy import float64
else:
    np = LazyModule("numpy")

MIN_MERGE_SIMILARITY = 0.6
FACES_PER_NAMED_PERSON = 32
SAMPLE_FACES_PER_PERSON = 4
DEFAULT_MERGE_SUGGESTIONS = 50
MAX_MERGE_SUGGESTIONS = 200
SIMILARITY_ROW_BLOCK = 1024
MAX_COMPARED_PEOPLE = MAX_CHAINED_GROUPS

PeopleFilter = Literal["named", "unnamed", "all"]

KINDS_OF_FILTER: dict[str, tuple[str, ...]] = {
    "named": (Person.KIND_USER,),
    "unnamed": (Person.KIND_CLUSTER,),
    "all": (Person.KIND_USER, Person.KIND_CLUSTER),
}


@dataclass(frozen=True)
class SuggestedPerson:
    id: int
    name: str
    kind: str
    face_count: int
    face_url: str
    sample_face_urls: list[str]


@dataclass(frozen=True)
class MergeSuggestion:
    person: SuggestedPerson
    other: SuggestedPerson
    similarity: float


def merge_suggestions(
    user: User, people: PeopleFilter = "all", limit: int = DEFAULT_MERGE_SUGGESTIONS
) -> list[MergeSuggestion]:
    ids, matrix = _stacked(compared_centroids(user, KINDS_OF_FILTER[people]))
    dismissed = DifferentPeople.objects.owned_by(user).pair_ids()
    close = [
        (similarity, pair)
        for first, second, similarity in close_pairs(matrix, MIN_MERGE_SIMILARITY)
        if (pair := ordered_pair(ids[first], ids[second])) not in dismissed
    ]
    close.sort(key=lambda found: (-found[0], found[1]))
    chosen = close[:limit]
    shown = suggested_people(user, {pk for _, pair in chosen for pk in pair})
    return [
        _suggestion(shown[first], shown[second], similarity)
        for similarity, (first, second) in chosen
        if first in shown and second in shown
    ]


def compared_centroids(
    user: User, kinds: tuple[str, ...]
) -> dict[int, npt.NDArray[float64]]:
    people = Person.objects.owned_by(user)
    centroids: dict[int, npt.NDArray[float64]] = {}
    if Person.KIND_USER in kinds:
        named = people.filter(kind=Person.KIND_USER).order_by("-face_count", "pk")
        centroids.update(labelled_centroids(user, named[:MAX_COMPARED_PEOPLE]))
    slots = MAX_COMPARED_PEOPLE - len(centroids)
    if Person.KIND_CLUSTER in kinds and slots > 0:
        clusters = (
            people.filter(kind=Person.KIND_CLUSTER)
            .annotate(left_to_label=Count("cluster_faces", filter=_unlabelled_q(user)))
            .filter(left_to_label__gt=0)
            .order_by("-left_to_label", "pk")
            .values_list("pk", flat=True)
        )
        centroids.update(person_centroids(user, clusters[:slots]))
    return centroids


def _unlabelled_q(user: User) -> Q:
    return (
        Q(cluster_faces__deleted=False, cluster_faces__person=None)
        & Face.objects.owner_q(user, through="cluster_faces__")
        & face_photo_shown_q("cluster_faces__")
    )


def labelled_centroids(
    user: User, named: QuerySet[Person]
) -> dict[int, npt.NDArray[float64]]:
    newest = (
        Face.objects.owned_by(user)
        .for_recognition()
        .filter(person__in=named)
        .annotate(
            newest=Window(
                RowNumber(), partition_by=F("person_id"), order_by=F("id").desc()
            )
        )
        .filter(newest__lte=FACES_PER_NAMED_PERSON)
        .order_by()
        .values("id")
    )
    rows = Face.objects.filter(pk__in=Subquery(newest)).values_list(
        "person_id", "encoding"
    )
    encodings: dict[int, list[npt.NDArray[float64]]] = defaultdict(list)
    for person_id, encoding in rows:
        encodings[person_id].append(unit_length(np.frombuffer(bytes.fromhex(encoding))))
    usual = _usual_length(
        len(vector) for vectors in encodings.values() for vector in vectors
    )
    return {
        person_id: unit_length(np.mean(kept, axis=0))
        for person_id, vectors in encodings.items()
        if (kept := [vector for vector in vectors if len(vector) == usual])
    }


def _usual_length(lengths: Iterable[int]) -> int:
    counted = Counter(lengths)
    return counted.most_common(1)[0][0] if counted else 0


def _stacked(
    centroids: Mapping[int, npt.NDArray[float64]],
) -> tuple[list[int], npt.NDArray[np.float32]]:
    usual = _usual_length(len(vector) for vector in centroids.values())
    ids = sorted(pk for pk, vector in centroids.items() if len(vector) == usual)
    if not ids:
        return [], np.zeros((0, 0), dtype=np.float32)
    return ids, np.stack([centroids[pk] for pk in ids]).astype(np.float32)


def close_pairs(
    matrix: npt.NDArray[np.float32], threshold: float
) -> list[tuple[int, int, float]]:
    found: list[tuple[int, int, float]] = []
    for start in range(0, len(matrix), SIMILARITY_ROW_BLOCK):
        block = matrix[start : start + SIMILARITY_ROW_BLOCK] @ matrix.T
        rows, columns = np.nonzero(block >= threshold)
        for row, column in zip(rows.tolist(), columns.tolist(), strict=True):
            if column > start + row:
                found.append((start + row, column, round(float(block[row, column]), 4)))
    return found


def suggested_people(user: User, ids: Collection[int]) -> dict[int, SuggestedPerson]:
    if not ids:
        return {}
    faces = Face.objects.owned_by(user).filter(deleted=False)
    labelled = faces.filter(person=OuterRef("pk")).order_by("id")
    suggested = faces.filter(cluster_person=OuterRef("pk"), person=None).order_by("id")
    people = (
        Person.objects.owned_by(user)
        .filter(pk__in=ids)
        .select_related("cover_face")
        .annotate(
            first_labelled_image=Subquery(labelled.values("image")[:1]),
            first_suggested_image=Subquery(suggested.values("image")[:1]),
            suggested_face_count=Count("cluster_faces", filter=_unlabelled_q(user)),
        )
    )
    samples = _sample_face_images(user, ids)
    result = {}
    for person in people:
        named = person.kind == Person.KIND_USER
        result[person.pk] = SuggestedPerson(
            id=person.pk,
            name=person.name,
            kind=person.kind,
            face_count=(
                person.face_count if named else getattr(person, "suggested_face_count")
            ),
            face_url=_cover_url(person, named),
            sample_face_urls=[_media_url(image) for image in samples[person.pk]],
        )
    return result


def _cover_url(person: Person, named: bool) -> str:
    if named and person.cover_face and person.cover_face.image.name:
        return _media_url(person.cover_face.image.name)
    image = getattr(
        person, "first_labelled_image" if named else "first_suggested_image"
    )
    return _media_url(image) if image else ""


def _media_url(image: str) -> str:
    return "/media/" + image


def _sample_face_images(user: User, ids: Collection[int]) -> dict[int, list[str]]:
    shown = (
        Face.objects.owned_by(user)
        .on_shown_photos()
        .filter(deleted=False)
        .exclude(image="")
        .exclude(image=None)
    )
    samples: dict[int, list[str]] = defaultdict(list)
    for key, faces in (
        ("person_id", shown.filter(person__in=ids, person__kind=Person.KIND_USER)),
        (
            "cluster_person_id",
            shown.filter(
                person=None,
                cluster_person__in=ids,
                cluster_person__kind=Person.KIND_CLUSTER,
            ),
        ),
    ):
        rows = (
            faces.annotate(
                place=Window(RowNumber(), partition_by=F(key), order_by=F("id").asc())
            )
            .filter(place__lte=SAMPLE_FACES_PER_PERSON)
            .order_by(key, "id")
            .values_list(key, "image")
        )
        for person_id, image in rows:
            samples[person_id].append(image)
    return samples


def _suggestion(
    first: SuggestedPerson, second: SuggestedPerson, similarity: float
) -> MergeSuggestion:
    target, source = sorted((first, second), key=_merge_target_rank)
    return MergeSuggestion(person=target, other=source, similarity=similarity)


def _merge_target_rank(person: SuggestedPerson) -> tuple[bool, int, int]:
    return (person.kind != Person.KIND_USER, -person.face_count, person.id)
