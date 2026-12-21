import uuid
from collections.abc import Callable, Collection

from django.db import transaction
from django.db.models import Q

from api.accounts.user_locks import lock_account
from api.models import User
from api.models.face import Face
from api.models.person import (
    Person,
    PersonQuerySet,
    get_or_create_person,
    matching_person_ids,
)
from api.photos.row_locks import lock_photos

MAX_LOCK_TRIES = 3


def referencing(person_ids: Collection[int]) -> Q:
    return (
        Q(person__in=person_ids)
        | Q(cluster_person__in=person_ids)
        | Q(classification_person__in=person_ids)
    )


def lock_faces(faces: Q) -> None:
    list(
        Face.objects.filter(faces)
        .order_by("pk")
        .select_for_update(no_key=True)
        .values_list("pk", flat=True)
    )


def lock_faces_of(person_ids: Collection[int]) -> None:
    lock_faces(referencing(person_ids))


def delete_people(people: PersonQuerySet) -> None:
    with transaction.atomic():
        locked = people.lock_for_delete()
        lock_faces_of(locked)
        Person.objects.filter(pk__in=locked).delete()


def is_cluster_label(user: User, name: str) -> bool:
    labels = Person.objects.owned_by(user).filter(
        kind__in=(Person.KIND_CLUSTER, Person.KIND_UNKNOWN)
    )
    return bool(matching_person_ids(labels, name))


class PeopleChangedError(Exception):
    pass


def _people_on(photo_ids: Collection[uuid.UUID]) -> set[int]:
    covered = Q(cover_photo__in=photo_ids) | Q(cover_face__photo__in=photo_ids)
    people = set(Person.objects.filter(covered).values_list("pk", flat=True))
    for row in Face.objects.filter(photo__in=photo_ids).values_list(
        "person_id", "cluster_person_id", "classification_person_id"
    ):
        people.update(filter(None, row))
    return people


def lock_people_and_faces(
    photo_ids: Collection[uuid.UUID],
) -> tuple[set[int], list[Face]]:
    faces = Face.objects.filter(photo__in=photo_ids).order_by("pk")
    for _ in range(MAX_LOCK_TRIES):
        with transaction.atomic():
            people = Person.objects.filter(pk__in=_people_on(photo_ids))
            locked = people.lock_for_update()
            rows = list(faces.select_for_update(no_key=True, of=("self",)))
            if _people_on(photo_ids) <= locked:
                return locked, rows
            transaction.set_rollback(True)
    raise PeopleChangedError(f"faces labelled {MAX_LOCK_TRIES} times meanwhile")


def change_faces_of[T](
    photo_ids: Collection[uuid.UUID], change: Callable[[list[Face]], T]
) -> T | None:
    try:
        with transaction.atomic():
            lock_photos(photo_ids, no_key=True)
            _, faces = lock_people_and_faces(photo_ids)
            return change(faces)
    except PeopleChangedError:
        return None


def person_named(name: str, owner: User, kind: str) -> Person:
    with transaction.atomic():
        lock_account(owner)
        return get_or_create_person(name=name, owner=owner, kind=kind)
