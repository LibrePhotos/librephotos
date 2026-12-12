from __future__ import annotations

from collections.abc import Collection

from django.db import models

from api.models.person import Person
from api.models.scopes import OwnedQuerySet
from api.models.user import User


class DifferentPeopleQuerySet(OwnedQuerySet["DifferentPeople"]):
    def pair_ids(self) -> set[tuple[int, int]]:
        return set(self.values_list("person_id", "other_id"))


class DifferentPeople(models.Model):
    owner = models.ForeignKey(User, on_delete=models.CASCADE)
    person = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="+")
    other = models.ForeignKey(Person, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    objects = DifferentPeopleQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("person", "other"), name="unique_different_people_pair"
            ),
            models.CheckConstraint(
                condition=models.Q(person__lt=models.F("other")),
                name="different_people_lower_id_first",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.person_id} != {self.other_id}"


def ordered_pair(first_id: int, second_id: int) -> tuple[int, int]:
    return (first_id, second_id) if first_id < second_id else (second_id, first_id)


def remember_different(user: User, first_id: int, second_id: int) -> None:
    person_id, other_id = ordered_pair(first_id, second_id)
    DifferentPeople.objects.get_or_create(
        owner=user, person_id=person_id, other_id=other_id
    )


def different_partners(user: User, person: Person) -> set[int]:
    pairs = DifferentPeople.objects.owned_by(user).filter(
        models.Q(person=person) | models.Q(other=person)
    )
    return {
        pk for pair in pairs.values_list("person_id", "other_id") for pk in pair
    } - {person.pk}


def move_different_people(
    user: User, target: Person, partners: Collection[int]
) -> None:
    DifferentPeople.objects.bulk_create(
        [
            DifferentPeople(owner=user, person_id=low, other_id=high)
            for low, high in (
                ordered_pair(target.pk, other)
                for other in sorted(set(partners) - {target.pk})
            )
        ],
        ignore_conflicts=True,
    )
