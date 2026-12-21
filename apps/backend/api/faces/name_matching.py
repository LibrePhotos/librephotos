from __future__ import annotations

import logging
import uuid
from collections import defaultdict
from collections.abc import Collection, Iterable, Iterator
from dataclasses import dataclass, field
from datetime import timedelta
from typing import TYPE_CHECKING, NamedTuple

from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone

from api.faces.accepted_names import accepted_pairs
from api.faces.name_vectors import (
    NamedVectors,
    VectorsBySpace,
    VectorSpace,
    in_unnamed_group_q,
    person_means,
    space_of,
    unit_vector,
    unnamed_group_means,
)
from api.faces.shared_names import FACES_TO_SHARE_A_NAME, shared_people
from api.jobs.queue import enqueue_task_at, waits_until
from api.lazy_import import LazyModule
from api.models.face import Face
from api.models.name_share import (
    NameMatching,
    NameRejection,
    NameShare,
    NameSuggestion,
)
from api.models.person import Person
from api.models.user import User
from api.photos.row_locks import lock_photos_of_faces

if TYPE_CHECKING:
    import numpy as np
else:
    np = LazyModule("numpy")

logger = logging.getLogger(__name__)

MIN_FACE_SIMILARITY = 0.5
MIN_GROUP_SIMILARITY = 0.5
MIN_GROUPED_FACE_SIMILARITY = 0.4
MIN_KNOWN_PERSON_SIMILARITY = 0.5
MAX_COMPARED_NAMES = 5000
FACES_PER_PAGE = 2000
MATCHING_DELAY = timedelta(seconds=5)
NAMING_DELAY = timedelta(minutes=1)


class Match(NamedTuple):
    person_id: int
    similarity: float


class SupersededError(Exception):
    pass


@dataclass(frozen=True)
class Names:
    people: VectorsBySpace
    of_group: dict[int, int] = field(default_factory=dict)


def request_name_matching(recipient_ids: Iterable[int]) -> None:
    wanted = sorted(set(recipient_ids))
    if not wanted:
        return
    with transaction.atomic():
        NameMatching.objects.bulk_create(
            [NameMatching(user_id=pk) for pk in wanted], ignore_conflicts=True
        )
        rows = NameMatching.objects.filter(pk__in=wanted)
        list(rows.order_by("pk").select_for_update(no_key=True).values_list("pk"))
        rows.update(requests=F("requests") + 1)
        _queue_matching(wanted, MATCHING_DELAY)


def _queue_matching(recipient_ids: Iterable[int], delay: timedelta) -> None:
    at = timezone.now() + delay
    for pk in recipient_ids:
        key = f"match-shared-names:{pk}:"
        if not waits_until(key, at):
            enqueue_task_at(
                match_shared_names, pk, at=at, dedupe_key=f"{key}{uuid.uuid4().hex}"
            )


def recipients_of_groups(group_ids: Collection[int]) -> set[int]:
    shares = NameShare.objects.filter(groups__in=group_ids)
    return set(shares.values_list("recipient_id", flat=True))


def recipients_of(owner: User) -> set[int]:
    shares = NameShare.objects.owned_by(owner)
    return set(shares.values_list("recipient_id", flat=True))


def recipients_involving(user: User) -> set[int]:
    shares = NameShare.objects.involving(user)
    return set(shares.values_list("recipient_id", flat=True))


def lock_names_for(user: User) -> int:
    NameMatching.objects.bulk_create([NameMatching(user=user)], ignore_conflicts=True)
    rows = NameMatching.objects.filter(pk=user.pk).select_for_update(no_key=True)
    return rows.values_list("requests", flat=True).get()


def match_after_naming(owner: User) -> None:
    _queue_matching(recipients_of(owner), NAMING_DELAY)


def match_after_new_faces(user: User) -> None:
    _queue_matching(recipients_involving(user), MATCHING_DELAY)


def lock_name_matching(going: Collection[int]) -> None:
    sharing = User.objects.filter(pk__in=going).exclude(name_shares_given=None)
    recipients = sharing.values_list("name_shares_given__recipient", flat=True)
    rows = NameMatching.objects.filter(pk__in={*going, *recipients}).order_by("pk")
    list(rows.select_for_update().values_list("pk", flat=True))


def match_shared_names(user_id: int) -> int | None:
    user = User.objects.filter(pk=user_id).first()
    if user is None:
        return None
    try:
        return _match(user, _newest_request(user))
    except SupersededError:
        return None


@transaction.atomic
def _newest_request(user: User) -> int:
    request = lock_names_for(user) + 1
    NameMatching.objects.filter(pk=user.pk).update(requests=request)
    return request


def _match(user: User, request: int) -> int:
    people = _people_to_compare(user)
    _forget_other_people(user, request, people)
    names = _names(user, people)
    matched = 0
    after = 0
    while page := _faces_after(user, after):
        matches = _matches_of(page, names)
        _store(user, request, [face.id for face in page], matches)
        matched += len(matches)
        after = page[-1].id
    logger.info("Matched %s faces of user %s with shared names", matched, user.pk)
    return matched


def _people_to_compare(user: User) -> list[int]:
    people = shared_people(user).values_list("pk", flat=True)
    return list(people[:MAX_COMPARED_NAMES])


@transaction.atomic
def _lock_request(user: User, request: int) -> None:
    current = NameMatching.objects.filter(pk=user.pk, requests=request)
    if not current.select_for_update(no_key=True).values_list("pk", flat=True):
        raise SupersededError


def _forget_other_people(user: User, request: int, people: list[int]) -> None:
    with transaction.atomic():
        _lock_request(user, request)
        mine = NameSuggestion.objects.owned_by(user)
        kept = set(people)
        sources = set(mine.values_list("source_person", flat=True))
        NameSuggestion.objects.filter(
            pk__in=mine.filter(source_person__in=sources - kept).values("pk")
        ).delete()


def _names(user: User, people: list[int]) -> Names:
    if not people:
        return Names({})
    shared = person_means(Face.objects.all(), people, FACES_TO_SHARE_A_NAME)
    own = Person.objects.owned_by(user).filter(kind=Person.KIND_USER)
    own_ids = own.order_by("-face_count", "pk").values_list("pk", flat=True)
    accepted = accepted_pairs(user)
    named = person_means(Face.objects.owned_by(user), own_ids[:MAX_COMPARED_NAMES])
    unknown = {
        space: vectors.without(_known(vectors, named.get(space), accepted))
        for space, vectors in shared.items()
    }
    compared = {space: vectors for space, vectors in unknown.items() if vectors.ids}
    return Names(compared, _groups_with_a_name(user, compared))


def _known(
    shared: NamedVectors, own: NamedVectors | None, accepted: set[tuple[int, int]]
) -> set[int]:
    if own is None:
        return set()
    similarity = shared.matrix @ own.matrix.T
    row_of = {pk: row for row, pk in enumerate(shared.ids)}
    column_of = {pk: column for column, pk in enumerate(own.ids)}
    for source_id, person_id in accepted:
        if source_id in row_of and person_id in column_of:
            similarity[row_of[source_id], column_of[person_id]] = -1.0
    closest = similarity.max(axis=1)
    rows = np.flatnonzero(closest >= MIN_KNOWN_PERSON_SIMILARITY)
    return {shared.ids[row] for row in rows.tolist()}


def _groups_with_a_name(user: User, people: VectorsBySpace) -> dict[int, int]:
    found: dict[int, int] = {}
    if not people:
        return found
    for means in unnamed_group_means(user):
        for space, groups in means.items():
            names = people.get(space)
            if names is None:
                continue
            similarity = groups.matrix @ names.matrix.T
            best = similarity.argmax(axis=1)
            closest = similarity.max(axis=1)
            for row in np.flatnonzero(closest >= MIN_GROUP_SIMILARITY).tolist():
                found[groups.ids[row]] = names.ids[int(best[row])]
    return found


class _UnnamedFace(NamedTuple):
    id: int
    group: int | None
    space: VectorSpace
    encoding: str


def _faces_after(user: User, after: int) -> list[_UnnamedFace]:
    faces = Face.objects.owned_by(user).for_recognition()
    grouped = Face.objects.filter(in_unnamed_group_q("cluster__"))
    rows = faces.filter(person=None, pk__gt=after).order_by("pk")[:FACES_PER_PAGE]
    page = list(rows.values_list("pk", "cluster", "encoded_by", "encoding"))
    in_group = set(
        grouped.filter(pk__in=[row[0] for row in page]).values_list("pk", flat=True)
    )
    return [
        _UnnamedFace(
            pk, cluster if pk in in_group else None, space_of(model, encoding), encoding
        )
        for pk, cluster, model, encoding in page
    ]


def _matches_of(page: list[_UnnamedFace], names: Names) -> dict[int, Match]:
    by_space: dict[VectorSpace, list[_UnnamedFace]] = defaultdict(list)
    for face in page:
        if face.space in names.people:
            by_space[face.space].append(face)
    rejected = _rejected([face.id for faces in by_space.values() for face in faces])
    return {
        face_id: match
        for space, faces in by_space.items()
        for face_id, match in _compare(faces, names, names.people[space], rejected)
    }


def _rejected(face_ids: list[int]) -> dict[int, set[int]]:
    rejected: dict[int, set[int]] = defaultdict(set)
    rows = NameRejection.objects.filter(face__in=face_ids)
    for face_id, person_id in rows.values_list("face_id", "source_person_id"):
        rejected[face_id].add(person_id)
    return rejected


def _compare(
    faces: list[_UnnamedFace],
    names: Names,
    people: NamedVectors,
    rejected: dict[int, set[int]],
) -> Iterator[tuple[int, Match]]:
    column = {pk: place for place, pk in enumerate(people.ids)}
    matrix = np.stack([unit_vector(face.encoding) for face in faces])
    similarity = matrix @ people.matrix.T
    for row, face in enumerate(faces):
        for person_id in rejected.get(face.id, ()):
            if person_id in column:
                similarity[row, column[person_id]] = -1.0
    best = similarity.argmax(axis=1)
    for row, face in enumerate(faces):
        place, least = int(best[row]), MIN_FACE_SIMILARITY
        if similarity[row, place] < least and face.group in names.of_group:
            place = column.get(names.of_group[face.group], place)
            least = MIN_GROUPED_FACE_SIMILARITY
        if similarity[row, place] >= least:
            yield face.id, Match(people.ids[place], float(similarity[row, place]))


def _store(
    user: User, request: int, face_ids: list[int], matches: dict[int, Match]
) -> None:
    with transaction.atomic():
        _lock_request(user, request)
        lock_photos_of_faces(matches)
        people = {match.person_id for match in matches.values()}
        there = Person.objects.filter(pk__in=people).lock_for_update()
        faces = Face.objects.filter(pk__in=matches).order_by("pk")
        kept = faces.select_for_update(no_key=True).values_list("pk", flat=True)
        rows = [
            NameSuggestion(
                face_id=pk,
                source_person_id=matches[pk].person_id,
                similarity=matches[pk].similarity,
            )
            for pk in kept
            if matches[pk].person_id in there
        ]
        stored = {row.face_id for row in rows}
        in_page = Q(face__gte=face_ids[0], face__lte=face_ids[-1], face__in=face_ids)
        stale = NameSuggestion.objects.owned_by(user).filter(in_page)
        stale.exclude(face__in=stored).delete()
        NameSuggestion.objects.bulk_create(
            rows,
            update_conflicts=True,
            unique_fields=["face"],
            update_fields=["source_person", "similarity"],
        )
