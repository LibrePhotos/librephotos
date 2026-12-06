from __future__ import annotations

from typing import Any
from unittest import mock

from rest_framework.test import APIClient

from api.models import Photo, PhotoEdit
from api.tests.editing.edited_photo import EXPOSURE, EditedPhotoTestCase
from api.tests.utils import api_error, create_test_user
from api.thumbnails import render

ROTATE = "/api/photosedit/rotate/"


class RotateRepeatTest(EditedPhotoTestCase):
    def details(self, client: Any = None) -> dict[str, Any]:
        response = (client or self.client).get(f"/api/photos/{self.photo.image_hash}/")
        self.assertEqual(response.status_code, 200, response.content[:300])
        return response.json()

    def rotate(self, angle: int, from_turn_state: str | None = None) -> Any:
        payload: dict[str, Any] = {"image_hash": self.photo.image_hash, "angle": angle}
        if from_turn_state is not None:
            payload["from_turn_state"] = from_turn_state
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(ROTATE, payload, format="json")

    def orientation(self) -> int:
        return Photo.objects.get(pk=self.photo.pk).local_orientation

    def test_a_request_sent_again_after_a_lost_answer_turns_once(self):
        seen = self.details()["turn_state"]

        first = self.rotate(90, seen)
        again = self.rotate(90, seen)

        self.assertEqual(first.status_code, 200, first.content[:300])
        self.assertEqual(first.json()["local_orientation"], 6)
        self.assertNotEqual(first.json()["turn_state"], seen)
        self.assertEqual(again.status_code, 409)
        self.assertEqual(api_error(again)["code"], "turn_moved_on")
        self.assertEqual(api_error(again)["local_orientation"], "6")
        self.assertEqual(api_error(again)["turn_state"], first.json()["turn_state"])
        self.assertEqual(self.orientation(), 6)
        self.assertEqual(self.details()["turn_state"], first.json()["turn_state"])

    def test_the_answer_names_the_state_the_next_turn_starts_from(self):
        first = self.rotate(90, self.details()["turn_state"])

        second = self.rotate(90, first.json()["turn_state"])

        self.assertEqual(second.status_code, 200, second.content[:300])
        self.assertEqual(self.orientation(), 3)

    def test_a_turn_made_on_another_device_refuses_a_turn_from_the_older_view(self):
        seen = self.details()["turn_state"]
        self.assertEqual(self.rotate(-90, seen).status_code, 200)

        other_device = self.rotate(90, seen)

        self.assertEqual(other_device.status_code, 409)
        self.assertEqual(self.orientation(), 8)

    def test_without_from_turn_state_every_request_turns(self):
        self.rotate(90)
        self.rotate(90)

        self.assertEqual(self.orientation(), 3)

    def test_an_edited_photo_is_turned_once_by_a_request_sent_again(self):
        self.save(EXPOSURE)
        seen = self.details()["turn_state"]
        version = PhotoEdit.objects.get(pk=self.photo.pk).version

        first = self.rotate(90, seen)
        again = self.rotate(90, seen)

        self.assertEqual(first.status_code, 200, first.content[:300])
        self.assertEqual(again.status_code, 409)
        self.assertEqual(api_error(again)["code"], "turn_moved_on")
        self.assertEqual(PhotoEdit.objects.get(pk=self.photo.pk).version, version + 1)

    def test_an_edit_saved_since_refuses_a_turn_from_the_unedited_view(self):
        seen = self.details()["turn_state"]
        self.save(EXPOSURE)

        response = self.rotate(90, seen)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.orientation(), 1)

    def test_only_the_owner_is_told_the_turn_state(self):
        stranger = create_test_user()
        self.photo.public = True
        self.photo.save(update_fields=["public"])
        client = APIClient()
        client.force_authenticate(user=stranger)

        self.assertIsNone(self.details(client).get("turn_state"))

    def test_the_answer_says_the_picture_of_the_turn_is_there(self):
        before = self.details()["thumbnail_revision"]

        answer = self.rotate(90).json()

        self.assertFalse(answer["picture_pending"])
        self.assertEqual(answer["thumbnail_revision"], before + 1)

    def test_the_answer_says_when_a_later_turn_is_still_being_rendered(self):
        before = self.details()["thumbnail_revision"]
        rotate_thumbnails = render.rotate_thumbnails

        def another_turn_arrives(*args: Any) -> bool:
            render.request_thumbnails(self.photo, self.photo.pk)
            return rotate_thumbnails(*args)

        with mock.patch.object(render, "rotate_thumbnails", another_turn_arrives):
            answer = self.rotate(90).json()

        self.assertTrue(answer["picture_pending"])
        self.assertEqual(answer["thumbnail_revision"], before)
