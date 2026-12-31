"""Person groups (#1126): which of a user's groups a person is in."""

from collections.abc import Collection, Iterable

from django.db import transaction
from django.utils import timezone

from api.faces.labels import PersonGoneError
from api.faces.name_matching import recipients_of_groups, request_name_matching
from api.models.person import Person
from api.models.person_group import PersonGroup
from api.models.user import User


@transaction.atomic
def set_person_groups(person: Person, groups: Iterable[PersonGroup]) -> list[int]:
    """Put ``person`` in exactly ``groups``; answer their ids in order.

    The caller resolves both against the requester (owned person, owned
    groups), so a person never lands in someone else's group. Each group that
    gained or lost the person gets a new ``last_modified``.
    """
    wanted = {group.pk for group in groups}
    current = set(person.groups.values_list("pk", flat=True))
    changed = wanted ^ current
    request_name_matching(recipients_of_groups(changed))
    person.groups.set(wanted)
    if changed:
        PersonGroup.objects.filter(pk__in=changed).update(last_modified=timezone.now())
    return sorted(wanted)


@transaction.atomic
def create_person_group(
    owner: User, name: str, people: Collection[Person]
) -> PersonGroup:
    wanted = {person.pk for person in people}
    there = Person.objects.owned_by(owner).filter(pk__in=wanted).lock_for_update()
    if there != wanted:
        raise PersonGoneError
    group = PersonGroup.objects.create(owner=owner, name=name)
    group.persons.set(wanted)
    return group


@transaction.atomic
def delete_person_group(group: PersonGroup) -> None:
    request_name_matching(recipients_of_groups([group.pk]))
    group.delete()
