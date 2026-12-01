from collections.abc import Collection

from django.db import transaction
from django.db.models import Q

from api.models.face import Face
from api.models.person import Person, PersonQuerySet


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
