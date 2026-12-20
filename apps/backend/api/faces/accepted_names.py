from collections import defaultdict
from collections.abc import Iterable

from django.db.models import Exists, F, OuterRef, Q

from api.models import Face, NameAcceptance, NameRejection, NameSuggestion, Person, User


def remember_acceptance(source_id: int, person: Person, faces: Iterable[Face]) -> None:
    NameAcceptance.objects.bulk_create(
        [
            NameAcceptance(face=face, source_person_id=source_id, person=person)
            for face in faces
        ],
        update_conflicts=True,
        unique_fields=["face"],
        update_fields=["source_person", "person"],
    )


def accepted_pairs(user: User) -> set[tuple[int, int]]:
    accepted = NameAcceptance.objects.owned_by(user).still_named()
    return set(accepted.values_list("source_person", "person"))


def refused_by_name(face_ids: Iterable[int]) -> dict[int, set[int]]:
    refused: dict[int, set[int]] = defaultdict(set)
    accepted = "source_person__accepted_as__"
    rows = NameRejection.objects.filter(
        **{
            "face__in": face_ids,
            f"{accepted}person__cluster_owner": F("face__photo__owner"),
            f"{accepted}face__person": F(f"{accepted}person"),
        }
    )
    for face_id, person_id in rows.values_list("face", f"{accepted}person").distinct():
        refused[face_id].add(person_id)
    return refused


def refused_for_q(person: Person) -> Q:
    accepted = NameAcceptance.objects.still_named().filter(person=person)
    names = NameRejection.objects.filter(
        face=OuterRef("pk"), source_person__in=accepted.values("source_person")
    )
    return Q(rejected_persons=person) | Q(Exists(names))


def move_shared_name(source: Person, target: Person) -> None:
    NameSuggestion.objects.filter(source_person=source).update(source_person=target)
    NameAcceptance.objects.filter(source_person=source).update(source_person=target)
    NameAcceptance.objects.filter(person=source).update(person=target)
    rejected = NameRejection.objects.filter(source_person=target)
    moved = NameRejection.objects.filter(source_person=source)
    moved.filter(face__in=list(rejected.values_list("face", flat=True))).delete()
    moved.update(source_person=target)
