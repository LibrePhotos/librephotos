from collections.abc import Callable
from functools import partial
from typing import Any
from unittest.mock import patch

from django.db import connection, transaction
from django.test import TransactionTestCase

from api.accounts.deletion import delete_account
from api.faces import groups, merge, name_answers, name_matching
from api.faces.classify import rejected_people_of
from api.faces.groups import set_person_groups
from api.faces.labels import PersonGoneError
from api.faces.merge import merge_people
from api.faces.name_answers import (
    Answer,
    NameTakenError,
    NotSuggestedError,
    accept_name,
    reject_name,
)
from api.faces.name_matching import Match, SupersededError, request_name_matching
from api.faces.people import delete_people
from api.faces.shared_names import SuggestionView
from api.models import (
    Face,
    NameRejection,
    NameShare,
    NameSuggestion,
    Person,
    PersonGroup,
    Photo,
)
from api.photos.row_locks import lock_photos
from api.tests.derived_race_threads import HeldRace
from api.tests.utils import (
    create_test_face,
    create_test_name_share,
    create_test_name_suggestion,
    create_test_photo,
    create_test_shared_person,
    create_test_user,
)

VIEW = SuggestionView("clustering", 0.7)


def answer_of(work: Callable[[], object]) -> Callable[[], object]:
    def run() -> object:
        try:
            return work()
        except (
            NameTakenError,
            NotSuggestedError,
            PersonGoneError,
            SupersededError,
        ) as error:
            return type(error).__name__

    return run


class NameShareLocksPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the transactions")
        self.anna, self.ben = create_test_user(), create_test_user()
        create_test_name_share(self.anna, self.ben)
        self.gerda = create_test_shared_person(self.anna, "Gerda")
        self.oma = create_test_shared_person(self.anna, "Oma")
        self.face = create_test_face(photo=create_test_photo(owner=self.ben))
        create_test_name_suggestion(self.face, self.gerda)
        request_name_matching([self.ben.pk])
        self.race = HeldRace()

    def held_after(self, module: Any, step: str) -> Any:
        real = getattr(module, step)

        def then_hold(*args: Any, **kwargs: Any) -> Any:
            answer = real(*args, **kwargs)
            self.race.hold_once()
            return answer

        return patch.object(module, step, then_hold)

    def store(self, request: int = 1) -> object:
        match = {self.face.pk: Match(self.gerda.pk, 0.8)}
        return answer_of(
            lambda: name_matching._store(self.ben, request, [self.face.pk], match)
        )()

    def reject(self) -> object:
        return answer_of(lambda: reject_name(self.ben, self.gerda.pk, VIEW, None))()

    def accept(self, name: str = "Gerda", face: Face | None = None) -> object:
        yes = Answer(name, [(face or self.face).pk])
        work = partial(accept_name, self.ben, self.gerda.pk, VIEW, yes)
        answer = answer_of(work)()
        return answer if isinstance(answer, str) else "accepted"

    def merge(self) -> object:
        return merge_people(self.anna, self.gerda, self.oma).moved

    def test_a_merge_waits_for_a_no_and_carries_it(self) -> None:
        with self.held_after(name_answers, "_lock_for_rejection"):
            self.race.run(self.reject, self.merge)

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder": [self.face.pk], "waiter": 3}, self.race.answers)
        self.assertEqual(self.oma, NameRejection.objects.get().source_person)

    def test_a_no_after_a_merge_finds_the_person_gone(self) -> None:
        with self.held_after(merge, "move_shared_name"):
            self.race.run(self.merge, self.reject)

        self.assertTrue(self.race.blocked)
        self.assertEqual("NotSuggestedError", self.race.answers["waiter"])
        self.assertEqual(self.oma, NameSuggestion.objects.get().source_person)

    def test_a_run_waits_for_a_merge_and_is_superseded(self) -> None:
        with self.held_after(merge, "move_shared_name"):
            self.race.run(self.merge, self.store)

        self.assertTrue(self.race.blocked)
        self.assertEqual("SupersededError", self.race.answers["waiter"])
        self.assertEqual(self.oma, NameSuggestion.objects.get().source_person)

    def test_deleting_a_person_waits_for_the_names_being_stored(self) -> None:
        def delete() -> object:
            return delete_people(Person.objects.filter(pk=self.gerda.pk))

        with self.held_after(name_matching, "_lock_request"):
            self.race.run(self.store, self.store)
        self.assertTrue(self.race.blocked)
        self.race = HeldRace()
        real = NameSuggestion.objects.bulk_create

        def hold(*args: Any, **kwargs: Any) -> Any:
            self.race.hold_once()
            return real(*args, **kwargs)

        with patch.object(NameSuggestion.objects, "bulk_create", hold):
            self.race.run(self.store, delete)

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)
        self.assertFalse(NameSuggestion.objects.exists())

    def test_a_request_waits_for_the_page_being_stored(self) -> None:
        def end_share() -> object:
            NameShare.objects.all().delete()
            return request_name_matching([self.ben.pk])

        with self.held_after(name_matching, "_lock_request"):
            self.race.run(self.store, end_share)

        self.assertTrue(self.race.blocked)
        self.assertEqual("SupersededError", self.store())

    def test_deleting_the_owner_waits_for_the_names_being_stored(self) -> None:
        real = NameSuggestion.objects.bulk_create

        def hold(*args: Any, **kwargs: Any) -> Any:
            self.race.hold_once()
            return real(*args, **kwargs)

        with patch.object(NameSuggestion.objects, "bulk_create", hold):
            self.race.run(self.store, lambda: delete_account(self.anna))

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)
        self.assertFalse(NameSuggestion.objects.exists())

    def test_leaving_a_shared_group_and_deleting_the_person_do_not_deadlock(self):
        group = PersonGroup.objects.create(name="Family", owner=self.anna)
        self.gerda.groups.add(group)
        share = NameShare.objects.get()
        share.groups.set([group])
        NameShare.objects.filter(pk=share.pk).update(everyone=False)

        def delete() -> object:
            with transaction.atomic():
                request_name_matching([self.ben.pk])
                return delete_people(Person.objects.filter(pk=self.gerda.pk))

        with self.held_after(groups, "request_name_matching"):
            self.race.run(lambda: set_person_groups(self.gerda, []), delete)

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)
        self.assertFalse(Person.objects.filter(pk=self.gerda.pk).exists())

    def test_removing_a_photo_waits_for_the_names_being_stored(self) -> None:
        def remove() -> object:
            with transaction.atomic():
                lock_photos([self.face.photo_id])
                return Photo.objects.filter(pk=self.face.photo_id).delete()

        with self.held_after(name_matching, "lock_photos_of_faces"):
            self.race.run(self.store, remove)

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)
        self.assertFalse(NameSuggestion.objects.exists())

    def test_deleting_the_recipient_waits_for_the_names_being_stored(self) -> None:
        with self.held_after(name_matching, "_lock_request"):
            self.race.run(self.store, lambda: delete_account(self.ben))

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)
        self.assertFalse(NameSuggestion.objects.exists())

    def test_two_yes_at_once_make_one_person(self) -> None:
        other = create_test_face(photo=create_test_photo(owner=self.ben))
        create_test_name_suggestion(other, self.gerda)

        with self.held_after(name_answers, "lock_account"):
            self.race.run(self.accept, lambda: self.accept("GERDA", other))

        self.assertTrue(self.race.blocked)
        self.assertEqual("accepted", self.race.answers["holder"])
        people = Person.objects.owned_by(self.ben).filter(name__iexact="gerda")
        self.assertEqual(1, people.count())

    def test_a_yes_and_a_no_at_once_keep_the_no_for_ones_own_person(self) -> None:
        refused = create_test_face(photo=create_test_photo(owner=self.ben))
        create_test_name_suggestion(refused, self.gerda)

        def refuse() -> object:
            return reject_name(self.ben, self.gerda.pk, VIEW, [refused.pk])

        for hold, wait in ((self.accept, refuse), (refuse, self.accept)):
            self.race = HeldRace()
            with self.held_after(name_answers, "lock_names_for"):
                self.race.run(hold, wait)

            self.assertTrue(self.race.blocked)
            person = Person.objects.owned_by(self.ben).get(name="Gerda")
            self.assertEqual(
                {refused.pk: {person.pk}}, rejected_people_of([refused.pk])
            )
            NameRejection.objects.all().delete()
            person.delete()

    def test_a_yes_waits_for_a_merge_and_finds_the_person_gone(self) -> None:
        with self.held_after(merge, "move_shared_name"):
            self.race.run(self.merge, self.accept)

        self.assertTrue(self.race.blocked)
        self.assertEqual("NotSuggestedError", self.race.answers["waiter"])
