import logging
from collections.abc import Collection
from dataclasses import dataclass

from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef, Q

from api.accounts.user_locks import lock_account
from api.faces.accepted_names import (
    accepted_people,
    refuse_people,
    remember_acceptance,
    take_back_refusals,
)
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
from api.models.person import PersonQuerySet, get_or_create_person, recount_people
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
    return {person.name.casefold(): person for person in people}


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
    name = name_or_person
    if name == Person.UNKNOWN_PERSON_NAME or is_cluster_label(user, name):
        raise ClusterLabelError(name)
    with transaction.atomic():
        lock_account(user)
        taken = people_by_name(user).get(name.casefold())
        if taken is not None:
            raise NameTakenError(taken)
        return _person_without_faces(user, name) or get_or_create_person(
            name=name, owner=user, kind=Person.KIND_USER
        )


def _person_without_faces(user: User, name: str) -> Person | None:
    people = _own_people(user).order_by("pk")
    alike = [one for one in people if one.name.casefold() == name.casefold()]
    person = min(alike, key=lambda one: one.name != name, default=None)
    if person is None or person.name == name:
        return person
    person.name = name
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
        refused = _refused_faces(user, source_id)
        lock_faces(Q(pk__in=asked | refused))
        wanted = own.filter(pk__in=asked - refused, person=None, deleted=False)
        result = relabel_faces(user, wanted, person, queue_write=True, merging=True)
        if result.faces:
            remember_acceptance(source_id, person)
            others = own.filter(pk__in=refused).exclude(person=person)
            refuse_people(others, {person.pk})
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
        people = accepted_people(user, source_id)
        kept = _lock_for_rejection(face_ids, source_id, people)
        if not kept:
            raise NotSuggestedError
        NameRejection.objects.bulk_create(
            [NameRejection(face_id=pk, source_person_id=source_id) for pk in kept],
            ignore_conflicts=True,
        )
        refuse_people(Face.objects.filter(pk__in=kept), people)
    return kept


def _lock_for_rejection(
    face_ids: list[int], source_id: int, people: set[int]
) -> list[int]:
    lock_photos_of_faces(face_ids)
    _lock_people(source_id, people)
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
        people = accepted_people(user, source_id)
        _lock_for_rejection(restored, source_id, people)
        rejected.delete()
        take_back_refusals(restored, people)
    return restored
