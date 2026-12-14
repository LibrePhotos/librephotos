from collections.abc import Callable
from contextlib import AbstractContextManager
from unittest.mock import patch

from django.db import connection, transaction
from django.test import TransactionTestCase

from api.metadata import edits
from api.models import Photo
from api.tests.derived_race_threads import HOLDER, WAITER, HeldRace
from api.tests.utils import create_test_photo, create_test_user

BEFORE = 2
FAVORITE = 4
NEW_STAR = 5


class RestoreRatingsRacePostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user, rating=FAVORITE)
        self.race = HeldRace()

    def _rows(self):
        return Photo.objects.filter(pk=self.photo.pk)

    def _undo(self) -> bool:
        restored = edits.restore_ratings(
            self._rows(),
            {self.photo.pk: BEFORE},
            self.user,
            rated_as={self.photo.pk: FAVORITE},
        )
        return self.photo.pk in restored

    def _star(self) -> int:
        return edits.set_rating(self._rows(), NEW_STAR, self.user)

    def _remove_favorite(self) -> int:
        return len(edits.set_favorite(self._rows(), False, self.user))

    def _then_wait(self, change: Callable[[], int]) -> Callable[[], int]:
        def change_then_wait() -> int:
            with transaction.atomic():
                changed = change()
                self.race.hold_once()
                return changed

        return change_then_wait

    def _held_before_the_write(self) -> AbstractContextManager[object]:
        real_store = edits._store_rating

        def hold_then_store(photo_ids, value, *, writes_back):
            self.race.hold_once()
            real_store(photo_ids, value, writes_back=writes_back)

        return patch.object(edits, "_store_rating", hold_then_store)

    def _assert_star_kept(self) -> None:
        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        self.assertTrue(self.race.blocked)
        self.assertEqual(NEW_STAR, self._rows().get().rating)

    def test_a_star_given_first_is_not_taken_back(self) -> None:
        self.race.run(hold=self._then_wait(self._star), wait=self._undo)

        self._assert_star_kept()
        self.assertFalse(self.race.answers[WAITER])

    def test_a_star_given_while_the_rating_is_restored_comes_after_it(self) -> None:
        with self._held_before_the_write():
            self.race.run(hold=self._undo, wait=self._star)

        self._assert_star_kept()
        self.assertTrue(self.race.answers[HOLDER])

    def test_a_favorite_is_not_removed_again_after_fewer_stars(self) -> None:
        self._rows().update(rating=BEFORE)
        edits.set_favorite(self._rows(), True, self.user)

        def one_star() -> int:
            return edits.set_rating(self._rows(), 1, self.user)

        self.race.run(hold=self._then_wait(one_star), wait=self._remove_favorite)

        self.assertTrue(self.race.blocked)
        self.assertEqual(0, self.race.answers[WAITER])
        self.assertEqual(1, self._rows().get().rating)

    def test_stars_given_while_a_favorite_is_removed_record_what_they_replace(
        self,
    ) -> None:
        self._rows().update(rating=BEFORE)
        edits.set_favorite(self._rows(), True, self.user)

        with self._held_before_the_write():
            self.race.run(hold=self._remove_favorite, wait=self._star)

        self._assert_star_kept()
        self.assertEqual(1, self._remove_favorite())
        self.assertEqual(BEFORE, self._rows().get().rating)
