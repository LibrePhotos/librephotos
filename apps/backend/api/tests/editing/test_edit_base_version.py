from __future__ import annotations

from typing import Any
from unittest import mock

from django.db import IntegrityError

from api.editing import renditions
from api.models import PhotoEdit
from api.tests.editing.edited_photo import CROP, EXPOSURE, EditedPhotoTestCase, body


class BaseVersionTest(EditedPhotoTestCase):
    def put_on(self, settings: dict[str, Any], base_version: int) -> Any:
        return self.put({**body(settings), "base_version": base_version})

    def test_a_save_on_the_current_version_is_stored(self):
        first = self.save(EXPOSURE)

        response = self.put_on(CROP, first["version"])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["version"], first["version"] + 1)
        self.assertEqual(response.json()["settings"], CROP)

    def test_a_photo_never_edited_takes_a_save_on_version_zero(self):
        response = self.put_on(EXPOSURE, 0)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["version"], 1)

    def test_the_second_of_two_tabs_opened_on_one_version_is_refused(self):
        opened = self.client.get(self.url()).json()["version"]
        self.assertEqual(self.put_on(EXPOSURE, opened).status_code, 200)

        response = self.put_on(CROP, opened)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["errors"][0]["code"], "edit_moved_on")
        self.assertEqual(response.json()["errors"][0]["version"], "1")
        edit = PhotoEdit.objects.get(pk=self.photo.pk)
        self.assertEqual(edit.version, 1)
        self.assertEqual(edit.settings, EXPOSURE)

    def test_a_save_on_version_zero_is_refused_once_the_photo_was_edited(self):
        self.save(EXPOSURE)

        response = self.put_on(CROP, 0)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(PhotoEdit.objects.get(pk=self.photo.pk).settings, EXPOSURE)

    def test_a_rotation_since_the_editor_opened_refuses_the_save(self):
        opened = self.save(EXPOSURE)["version"]
        with self.captureOnCommitCallbacks(execute=True):
            self.assertTrue(renditions.rotate_edit(self.photo, 90, False))

        response = self.put_on(CROP, opened)

        self.assertEqual(response.status_code, 409)

    def test_a_save_without_a_base_version_still_overwrites(self):
        self.save(EXPOSURE)
        self.save(CROP)

        response = self.put(body(EXPOSURE))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["version"], 3)

    def test_a_first_save_that_loses_the_row_insert_is_refused(self):
        collide = IntegrityError("duplicate key value violates unique constraint")
        with mock.patch.object(PhotoEdit, "save", side_effect=collide):
            response = self.put_on(EXPOSURE, 0)

        self.assertEqual(response.status_code, 409)

    def test_a_save_on_the_version_a_409_named_is_stored(self):
        opened = self.client.get(self.url()).json()["version"]
        self.put_on(EXPOSURE, opened)
        refused = self.put_on(CROP, opened).json()["errors"][0]["version"]

        response = self.put_on(CROP, int(refused))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["settings"], CROP)

    def test_a_negative_base_version_is_a_400(self):
        response = self.put_on(EXPOSURE, -1)

        self.assertEqual(response.status_code, 400)
