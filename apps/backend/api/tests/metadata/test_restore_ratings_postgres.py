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
            self._rows(), {self.photo.pk: BEFORE}, self.user, rated_as=FAVORITE
        )
        return self.photo.pk in restored

    def _star(self) -> int:
        return edits.set_rating(self._rows(), NEW_STAR, self.user)

    def _assert_star_kept(self) -> None:
        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        self.assertTrue(self.race.blocked)
        self.assertEqual(NEW_STAR, self._rows().get().rating)

    def test_a_star_given_first_is_not_taken_back(self) -> None:
        def star_then_wait() -> int:
            with transaction.atomic():
                rated = self._star()
                self.race.hold_once()
                return rated

        self.race.run(hold=star_then_wait, wait=self._undo)

        self._assert_star_kept()
        self.assertFalse(self.race.answers[WAITER])

    def test_a_star_given_while_the_rating_is_restored_comes_after_it(self) -> None:
        real_store = edits._store_rating

        def hold_then_store(photos, value, user):
            self.race.hold_once()
            return real_store(photos, value, user)

        with patch.object(edits, "_store_rating", hold_then_store):
            self.race.run(hold=self._undo, wait=self._star)

        self._assert_star_kept()
        self.assertTrue(self.race.answers[HOLDER])
