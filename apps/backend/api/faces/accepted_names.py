from collections.abc import Collection

from django.db.models import Model, QuerySet

from api.faces.labels import forget_rejections
from api.models import Face, NameAcceptance, NameRejection, NameSuggestion, Person, User
from api.models.face import FaceQuerySet


def remember_acceptance(source_id: int, person: Person) -> None:
    NameAcceptance.objects.bulk_create(
        [NameAcceptance(source_person_id=source_id, person=person)],
        ignore_conflicts=True,
    )


def accepted_people(user: User, source_id: int) -> set[int]:
    accepted = NameAcceptance.objects.owned_by(user).filter(source_person=source_id)
    return set(accepted.values_list("person_id", flat=True))


def refuse_people(faces: FaceQuerySet, person_ids: Collection[int]) -> None:
    refusal = Face.rejected_persons.through
    refusal.objects.bulk_create(
        [
            refusal(face_id=face_id, person_id=person_id)
            for face_id in faces.order_by("pk").values_list("pk", flat=True)
            for person_id in sorted(person_ids)
        ],
        ignore_conflicts=True,
    )


def take_back_refusals(face_ids: Collection[int], person_ids: set[int]) -> None:
    forget_rejections(dict.fromkeys(face_ids, person_ids))


def move_shared_name(source: Person, target: Person) -> None:
    NameSuggestion.objects.filter(source_person=source).update(source_person=target)
    _move(NameRejection.objects.all(), "source_person", "face", source, target)
    _move(NameAcceptance.objects.all(), "source_person", "person", source, target)
    _move(NameAcceptance.objects.all(), "person", "source_person", source, target)


def _move[M: Model](
    rows: QuerySet[M], column: str, other: str, source: Person, target: Person
) -> None:
    there = list(rows.filter(**{column: target}).values_list(other, flat=True))
    moved = rows.filter(**{column: source})
    moved.filter(**{f"{other}__in": there}).delete()
    moved.update(**{column: target})
