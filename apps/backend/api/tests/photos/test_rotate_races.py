from django.db import connection
from django.test import TestCase

from api.metadata.photo_writer import rotate_photo
from api.models.photo_metadata import PhotoMetadata
from api.tests.photos.rotate_race_support import fake_rendering, fresh, on_disk
from api.tests.utils import create_test_photo, create_test_user


class RotateRaceTest(TestCase):
    def setUp(self):
        self.thumbnails = fake_rendering(self)
        self.user = create_test_user()

    def half_turn(self):
        photo = fresh(create_test_photo(owner=self.user))
        rotate_photo(photo, 180)
        return fresh(photo).local_orientation

    def test_two_clicks_loaded_before_either_saved_keep_both_turns(self):
        photo = create_test_photo(owner=self.user)
        first, second = fresh(photo), fresh(photo)

        rotate_photo(first, -90)
        rotate_photo(second, -90)

        self.assertEqual(self.half_turn(), fresh(photo).local_orientation)

    def test_the_thumbnails_are_rendered_while_the_photo_row_is_held(self):
        photo = fresh(create_test_photo(owner=self.user))
        outside = len(connection.atomic_blocks)

        rotate_photo(photo, -90)

        self.assertEqual([outside + 1], self.thumbnails.atomic_depths)
        row = fresh(photo)
        shown = on_disk(row)
        self.assertEqual(
            f"orientation {row.local_orientation}", shown["thumbnails_big"]
        )
        self.assertEqual(shown["thumbnails_big"], shown["square_thumbnails"])

    def test_two_quarter_turns_from_stale_rows_keep_the_shown_size(self):
        photo = create_test_photo(owner=self.user, width=400, height=300)
        first, second = fresh(photo), fresh(photo)

        rotate_photo(first, -90)
        rotate_photo(second, -90)

        size = PhotoMetadata.objects.values_list("width", "height").get(photo=photo)
        self.assertEqual((400, 300), size)
