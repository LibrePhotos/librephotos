import logging
from dataclasses import dataclass

from django.db import transaction

from api.accounts.user_locks import lock_account
from api.faces.labels import (
    FaceLabels,
    PersonGoneError,
    RelabelResult,
    relabel_faces,
)
from api.faces.name_matching import request_name_matching
from api.faces.people import is_cluster_label
from api.faces.shared_names import (
    SuggestionView,
    shared_people,
    suggested_face_ids,
)
from api.faces.twins import twin_faces
from api.models import (
    Face,
    NameRejection,
    NameSuggestion,
    Person,
    Photo,
    User,
)
from api.models.person import get_or_create_person
from api.photos.row_locks import lock_photos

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
    face_ids: list[int] | None = None
    name: str | None = None
    person_id: int | None = None


@dataclass(frozen=True)
class AcceptedName:
    person: Person
    face_ids: list[int]
    previous: list[FaceLabels]


def people_by_name(user: User) -> dict[str, Person]:
    people = Person.objects.owned_by(user).filter(kind=Person.KIND_USER)
    return {person.name.casefold(): person for person in people.order_by("-pk")}


def accept_name(
    user: User, source_id: int, view: SuggestionView, answer: Answer
) -> AcceptedName:
    face_ids = suggested_face_ids(user, source_id, view, answer.face_ids)
    if not face_ids:
        raise NotSuggestedError
    for _ in range(ACCEPT_ATTEMPTS):
        person = _person_to_name(user, source_id, answer)
        try:
            result = _label(user, face_ids, person)
        except PersonGoneError:
            continue
        if not result.faces:
            raise NotSuggestedError
        logger.info(
            "User %s named %s faces from a shared name", user.pk, len(result.faces)
        )
        return AcceptedName(person, [face.pk for face in result.faces], result.previous)
    raise NoSuchPersonError


def _person_to_name(user: User, source_id: int, answer: Answer) -> Person:
    if answer.person_id is not None:
        return _own_person(user, answer.person_id)
    name = answer.name or _shared_name(source_id)
    if name == Person.UNKNOWN_PERSON_NAME or is_cluster_label(user, name):
        raise ClusterLabelError(name)
    with transaction.atomic():
        lock_account(user)
        taken = people_by_name(user).get(name.casefold())
        if taken is not None:
            raise NameTakenError(taken)
        return get_or_create_person(name=name, owner=user, kind=Person.KIND_USER)


def _own_person(user: User, person_id: int) -> Person:
    own = Person.objects.owned_by(user).filter(kind=Person.KIND_USER, pk=person_id)
    person = own.first()
    if person is None:
        raise NoSuchPersonError
    return person


def _shared_name(source_id: int) -> str:
    name = Person.objects.filter(pk=source_id).values_list("name", flat=True).first()
    if name is None:
        raise NotSuggestedError
    return name


def _label(user: User, face_ids: list[int], person: Person) -> RelabelResult:
    own = Face.objects.owned_by(user)
    chosen = own.filter(pk__in=face_ids).select_related("photo__metadata")
    twins = [face.pk for face in twin_faces(user, chosen, person)]
    unnamed = own.filter(pk__in=[*face_ids, *twins], person=None, deleted=False)
    return relabel_faces(user, unnamed, person, queue_write=True)


def reject_name(
    user: User, source_id: int, view: SuggestionView, chosen: list[int] | None
) -> list[int]:
    face_ids = suggested_face_ids(user, source_id, view, chosen)
    with transaction.atomic():
        kept = _lock_for_rejection(face_ids, source_id)
        if not kept:
            raise NotSuggestedError
        NameRejection.objects.bulk_create(
            [NameRejection(face_id=pk, source_person_id=source_id) for pk in kept],
            ignore_conflicts=True,
        )
    return kept


def _lock_for_rejection(face_ids: list[int], source_id: int) -> list[int]:
    photos = Photo.objects.filter(faces__in=face_ids)
    lock_photos(photos.values_list("pk", flat=True).distinct(), no_key=True)
    if not Person.objects.filter(pk=source_id).lock_for_update():
        return []
    faces = Face.objects.filter(pk__in=face_ids).order_by("pk")
    return list(faces.values_list("pk", flat=True))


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
        rejected.delete()
    return restored


def move_shared_name(source: Person, target: Person) -> None:
    NameSuggestion.objects.filter(source_person=source).update(source_person=target)
    rejected = NameRejection.objects.filter(source_person=source)
    NameRejection.objects.bulk_create(
        [
            NameRejection(face_id=face_id, source_person=target)
            for face_id in rejected.values_list("face_id", flat=True)
        ],
        ignore_conflicts=True,
    )
