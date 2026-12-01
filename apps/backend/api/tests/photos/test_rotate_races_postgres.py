from django.db import connection
from django.test import TransactionTestCase

from api.metadata.orientation import compose_orientation
from api.metadata.photo_writer import rotate_photo
from api.tests.derived_race_threads import HOLDER, WAITER, HeldRace
from api.tests.photos.rotate_race_support import fake_rendering, fresh, on_disk
from api.tests.utils import create_test_photo, create_test_user


class RotateRacePostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        self.thumbnails = fake_rendering(self)
        self.photo = create_test_photo(owner=create_test_user())

    def test_a_second_click_waits_for_the_first_ones_thumbnails(self):
        race = HeldRace()
        self.thumbnails.after_big = race.hold_once
        seen_while_blocked = []

        race.run(
            hold=lambda: rotate_photo(fresh(self.photo), -90),
            wait=lambda: rotate_photo(fresh(self.photo), -90),
            while_blocked=lambda: seen_while_blocked.append(
                fresh(self.photo).local_orientation
            ),
        )

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        self.assertEqual([1], seen_while_blocked)
        row = fresh(self.photo)
        two_turns = compose_orientation(
            compose_orientation(1, delta_angle_cw=270), delta_angle_cw=270
        )
        self.assertEqual(two_turns, row.local_orientation)
        shown = on_disk(row)
        self.assertEqual(f"orientation {two_turns}", shown["thumbnails_big"])
        self.assertEqual(shown["thumbnails_big"], shown["square_thumbnails"])
