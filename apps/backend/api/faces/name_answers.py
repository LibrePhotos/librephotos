import logging
from collections.abc import Collection
from dataclasses import dataclass

from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef, Q

from api.accounts.user_locks import lock_account
from api.faces.accepted_names import accepted_pairs, remember_acceptance
from api.faces.labels import (
    FaceLabels,
    PersonGoneError,
    RelabelResult,
    index_missing_photos,
    relabel_faces,
)
from api.faces.name_matching import lock_names_for, request_name_matching
from api.faces.people import is_cluster_label, lock_faces
from api.faces.shared_names import (
    SuggestionView,
    shared_people,
    suggested_face_ids,
)
from api.faces.twins import twin_faces
from api.models import Face, NameRejection, Person, User
from api.models.person import (
    PersonQuerySet,
    clean_person_name,
    get_or_create_person,
    normalize_person_name,
    recount_people,
)
from api.photos.row_locks import lock_photos_of_faces

logger = logging.getLogger(__name__)

ACCEPT_ATTEMPTS = 3


class NotSuggestedError(Exception):
    pass


class NoSuchPersonError(Exception):
    pass


class ClusterLabelError(Exception):
    pass


class NameTakenError(Exception):
    def __init__(self, person: Person) -> None:
        super().__init__("This name belongs to one of your people")
        self.person = person


@dataclass(frozen=True)
class Answer:
    name_or_person: str | int
    face_ids: list[int] | None = None


@dataclass(frozen=True)
class AcceptedName:
    person: Person
    face_ids: list[int]
    previous: list[FaceLabels]


def _own_people(user: User) -> PersonQuerySet:
    return Person.objects.owned_by(user).filter(kind=Person.KIND_USER)


def people_by_name(user: User) -> dict[str, Person]:
    faces = ("person", "cluster_person", "classification_person")
    with_a_face = Q()
    for relation in faces:
        with_a_face |= Q(Exists(Face.objects.filter(**{relation: OuterRef("pk")})))
    people = _own_people(user).filter(with_a_face).order_by("-pk")
    return {normalize_person_name(person.name): person for person in people}


def accept_name(
    user: User, source_id: int, view: SuggestionView, answer: Answer
) -> AcceptedName:
    face_ids = suggested_face_ids(user, source_id, view, answer.face_ids)
    if not face_ids:
        raise NotSuggestedError
    for _ in range(ACCEPT_ATTEMPTS):
        try:
            person = _person_to_name(user, answer.name_or_person)
            result = _label(user, source_id, face_ids, person)
        except PersonGoneError:
            continue
        if not result.faces:
            raise NotSuggestedError
        logger.info(
            "User %s named %s faces from a shared name", user.pk, len(result.faces)
        )
        return AcceptedName(person, [face.pk for face in result.faces], result.previous)
    raise NoSuchPersonError


def _person_to_name(user: User, name_or_person: str | int) -> Person:
    if isinstance(name_or_person, int):
        person = _own_people(user).filter(pk=name_or_person).first()
        if person is None:
            raise NoSuchPersonError
        return person
    name = clean_person_name(name_or_person)
    key = normalize_person_name(name)
    if key == normalize_person_name(Person.UNKNOWN_PERSON_NAME) or is_cluster_label(
        user, name
    ):
        raise ClusterLabelError(name)
    with transaction.atomic():
        lock_account(user)
        taken = people_by_name(user).get(key)
        if taken is not None:
            raise NameTakenError(taken)
        return _person_without_faces(user, name) or get_or_create_person(
            name=name, owner=user, kind=Person.KIND_USER
        )


def _person_without_faces(user: User, name: str) -> Person | None:
    cleaned = clean_person_name(name)
    key = normalize_person_name(cleaned)
    people = _own_people(user).order_by("pk")
    alike = [one for one in people if normalize_person_name(one.name) == key]
    person = min(alike, key=lambda one: one.name != cleaned, default=None)
    if person is None or person.name == cleaned:
        return person
    person.name = cleaned
    try:
        with transaction.atomic():
            person.save(update_fields=["name"])
    except IntegrityError, Person.NotUpdated:
        raise PersonGoneError
    return person


def _label(
    user: User, source_id: int, face_ids: list[int], person: Person
) -> RelabelResult:
    own = Face.objects.owned_by(user)
    chosen = own.filter(pk__in=face_ids).select_related("photo__metadata")
    asked = {*face_ids, *(face.pk for face in twin_faces(user, chosen, person))}
    with transaction.atomic():
        lock_names_for(user)
        _lock_people(source_id, {person.pk})
        asked -= _refused_faces(user, source_id)
        wanted = own.filter(pk__in=asked, person=None, deleted=False)
        known = (source_id, person.pk) in accepted_pairs(user)
        result = relabel_faces(user, wanted, person, queue_write=True, merging=True)
        if result.faces:
            if not known:
                request_name_matching([user.pk])
            remember_acceptance(source_id, person, result.faces)
            recount_people([person.pk])
    index_missing_photos(result.photos)
    return result


def _lock_people(source_id: int, own_ids: Collection[int]) -> None:
    locked = Person.objects.filter(pk__in={source_id, *own_ids}).lock_for_update()
    if source_id not in locked:
        raise NotSuggestedError
    if not locked.issuperset(own_ids):
        raise PersonGoneError


def _refused_faces(user: User, source_id: int) -> set[int]:
    refused = NameRejection.objects.owned_by(user).filter(source_person=source_id)
    return set(refused.values_list("face_id", flat=True))


def reject_name(
    user: User, source_id: int, view: SuggestionView, chosen: list[int] | None
) -> list[int]:
    face_ids = suggested_face_ids(user, source_id, view, chosen)
    with transaction.atomic():
        lock_names_for(user)
        kept = _lock_for_rejection(face_ids, source_id)
        if not kept:
            raise NotSuggestedError
        NameRejection.objects.bulk_create(
            [NameRejection(face_id=pk, source_person_id=source_id) for pk in kept],
            ignore_conflicts=True,
        )
    return kept


def _lock_for_rejection(face_ids: list[int], source_id: int) -> list[int]:
    lock_photos_of_faces(face_ids)
    _lock_people(source_id, ())
    lock_faces(Q(pk__in=face_ids))
    unnamed = Face.objects.filter(pk__in=face_ids, person=None).order_by("pk")
    return list(unnamed.values_list("pk", flat=True))


def restore_name(user: User, source_id: int, face_ids: list[int]) -> list[int]:
    if not shared_people(user).filter(pk=source_id).exists():
        raise NotSuggestedError
    rejected = NameRejection.objects.owned_by(user).filter(
        source_person=source_id, face__in=face_ids
    )
    with transaction.atomic():
        request_name_matching([user.pk])
        restored = sorted(rejected.values_list("face_id", flat=True))
        if not restored:
            raise NotSuggestedError
        _lock_for_rejection(restored, source_id)
        rejected.delete()
    return restored
