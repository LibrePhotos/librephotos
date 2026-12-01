import uuid
from unittest.mock import patch

import numpy as np
from django.db import connection, transaction
from django.test import TransactionTestCase

from api.directory_watcher import file_handlers
from api.editing import files, renditions
from api.editing.recipe import recipe_from_json
from api.metadata import photo_writer
from api.metadata.orientation import compose_orientation
from api.metadata.photo_writer import rotate_photo
from api.models import File, Photo, PhotoEdit
from api.models.thumbnail import Thumbnail
from api.tests.derived_race_threads import HOLDER, WAITER, HeldRace
from api.tests.editing.edited_photo import EXPOSURE
from api.tests.photos.rotate_race_support import fake_rendering, fresh, on_disk
from api.tests.utils import create_test_photo, create_test_photo_edit, create_test_user
from api.thumbnails import render


class RotateRacePostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        self.thumbnails = fake_rendering(self)
        self.photo = create_test_photo(owner=create_test_user())

    def test_a_second_click_does_not_wait_for_the_first_ones_render(self):
        race = HeldRace()
        self.thumbnails.after_big = race.hold_once

        race.run(
            hold=lambda: rotate_photo(fresh(self.photo), -90),
            wait=lambda: rotate_photo(fresh(self.photo), -90),
        )

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertFalse(race.blocked)
        row = fresh(self.photo)
        two_turns = compose_orientation(
            compose_orientation(1, delta_angle_cw=270), delta_angle_cw=270
        )
        self.assertEqual(two_turns, row.local_orientation)
        shown = on_disk(row)
        self.assertEqual(f"orientation {two_turns}", shown["thumbnails_big"])
        self.assertEqual(shown["thumbnails_big"], shown["square_thumbnails"])

    def test_a_rotation_waits_for_an_editor_save_instead_of_deadlocking(self):
        create_test_photo_edit(self.photo)
        race = HeldRace()
        real_touch = renditions._touch

        def preview(photo, path, recipe):
            part = files.write_part(
                np.full((4, 6, 3), 128, dtype=np.uint8),
                files.preview_path(photo.image_hash),
                files.PREVIEW_JPEG,
            )
            return renditions._Preview(part, 6, 4, 6, 4)

        def show(photo, edit, before, after, disk):
            render.bump_revision(photo.pk)

        def hold_then_touch(photo):
            race.hold_once()
            real_touch(photo)

        step = {"action": "set", "at": "2026-12-01T09:00:00Z", "settings": EXPOSURE}
        with (
            patch.object(renditions, "editable_file", return_value="picture.jpg"),
            patch.object(renditions, "_render_preview", preview),
            patch.object(renditions, "_show", show),
            patch.object(renditions, "_touch", hold_then_touch),
            patch.object(renditions, "_queue_rendition"),
        ):
            race.run(
                hold=lambda: renditions.save_edit(
                    Photo.objects.get(pk=self.photo.pk),
                    recipe_from_json(EXPOSURE),
                    [step],
                    0,
                ),
                wait=lambda: rotate_photo(fresh(self.photo), -90),
            )

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        edit = PhotoEdit.objects.get(pk=self.photo.pk)
        self.assertEqual(3, edit.version)
        self.assertEqual(2, len(edit.history))
        self.assertEqual(1, Photo.objects.get(pk=self.photo.pk).local_orientation)
        self.assertGreater(Thumbnail.objects.get(pk=self.photo.pk).revision, 1)

    def test_a_turn_waits_for_a_rekey_instead_of_deadlocking(self):
        race = HeldRace()
        old_hash = self.photo.main_file.hash

        def rekey():
            with transaction.atomic():
                file_handlers._lock_photos_for_rekey([self.photo.pk])
                existing = File.objects.get(pk=old_hash)
                existing.rekey(uuid.uuid4().hex, existing.type)
                race.hold_once()
                file_handlers._discard_cheap_derived_content(
                    Photo.objects.get(pk=self.photo.pk), old_hash
                )

        race.run(
            hold=rekey,
            wait=lambda: photo_writer._turn(fresh(self.photo), 270, False),
        )

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        self.assertNotEqual(1, Photo.objects.get(pk=self.photo.pk).local_orientation)
        self.assertGreater(Thumbnail.objects.get(pk=self.photo.pk).render_version, 0)
