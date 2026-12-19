from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from api.metadata.jobs import write_photo_ratings
from api.models import Photo, User
from api.tests.utils import create_test_photo, create_test_user

FAVORITE_URL = "/api/photosedit/favorite/"
URL = "/api/photosedit/restore-ratings/"


class RestorePhotoRatingsTest(TestCase):
    def setUp(self) -> None:
        self.client = APIClient()
        self.user = create_test_user(favorite_min_rating=4)
        self.client.force_authenticate(user=self.user)

    def _photos(self, *ratings: int) -> list[Photo]:
        return [create_test_photo(owner=self.user, rating=rating) for rating in ratings]

    def _ratings(self, photos: list[Photo]) -> list[int]:
        return [Photo.objects.get(pk=photo.pk).rating for photo in photos]

    def _favorite(self, photos: list[Photo], favorite: bool = True) -> dict:
        return self.client.post(
            FAVORITE_URL,
            {"image_hashes": [p.image_hash for p in photos], "favorite": favorite},
            format="json",
        ).json()

    def _undo(self, changed: dict, rated_as: str = "new_ratings") -> dict:
        field = {"new_ratings": "new_ratings", "rated_as": "new_rating"}[rated_as]
        response = self.client.post(
            URL,
            {"ratings": changed["previous_ratings"], rated_as: changed[field]},
            format="json",
        )
        self.assertEqual(200, response.status_code, response.content)
        return response.json()

    def test_every_photo_gets_back_what_was_stored(self) -> None:
        photos = self._photos(-1, 3, 0, 3)

        changed = self._favorite(photos)
        self.assertEqual([4, 4, 4, 4], self._ratings(photos))
        body = self._undo(changed)

        self.assertEqual([-1, 3, 0, 3], self._ratings(photos))
        self.assertEqual(4, body["count"])
        self.assertCountEqual([p.image_hash for p in photos], body["updated_hashes"])

    def test_a_client_that_sends_the_one_new_rating(self) -> None:
        photos = self._photos(-1, 3)
        changed = self._favorite(photos)
        Photo.objects.filter(pk=photos[1].pk).update(rating=5)

        body = self._undo(changed, "rated_as")

        self.assertEqual([-1, 5], self._ratings(photos))
        self.assertEqual([photos[0].image_hash], body["updated_hashes"])
        self.assertEqual([photos[1].image_hash], body["not_updated_hashes"])

    def test_photos_that_got_different_ratings(self) -> None:
        photos = self._photos(1, 2, 5, 3)
        self._favorite(photos[:2])
        self._favorite(photos[3:])

        changed = self._favorite(photos, favorite=False)
        self.assertEqual([1, 2, 0, 3], self._ratings(photos))
        Photo.objects.filter(pk=photos[3].pk).update(rating=1)
        body = self._undo(changed)

        self.assertEqual([4, 4, 5, 1], self._ratings(photos))
        self.assertEqual([photos[3].image_hash], body["not_updated_hashes"])

    def test_undoing_the_removal_of_a_favorite_gives_the_file_rating_back(self) -> None:
        photos = self._photos(99, 5)

        self._undo(self._favorite(photos, favorite=False))

        self.assertEqual([99, 5], self._ratings(photos))

    def test_a_photo_rated_since_keeps_its_rating(self) -> None:
        photos = self._photos(-1, 2)
        changed = self._favorite(photos)
        Photo.objects.filter(pk=photos[1].pk).update(rating=5)

        body = self._undo(changed)

        self.assertEqual([-1, 5], self._ratings(photos))
        self.assertEqual([photos[0].image_hash], body["updated_hashes"])
        self.assertEqual([photos[1].image_hash], body["not_updated_hashes"])

    def test_a_photo_that_is_gone_does_not_stop_the_others(self) -> None:
        photos = self._photos(1, 2)
        changed = self._favorite(photos)
        photos[0].delete()

        body = self._undo(changed)

        self.assertEqual([2], self._ratings(photos[1:]))
        self.assertEqual(1, body["count"])
        self.assertEqual([], body["not_updated_hashes"])

    def test_a_photo_named_by_its_id(self) -> None:
        [photo] = self._photos(-1)
        changed = self.client.post(
            FAVORITE_URL,
            {"image_hashes": [str(photo.pk)], "favorite": True},
            format="json",
        ).json()

        self.assertEqual([str(photo.pk)], self._undo(changed)["updated_hashes"])
        self.assertEqual([-1], self._ratings([photo]))

    def test_another_users_photo_is_left_alone(self) -> None:
        theirs = create_test_photo(owner=create_test_user(), rating=4)

        body = self._undo(
            {
                "previous_ratings": {theirs.image_hash: 1},
                "new_ratings": {theirs.image_hash: 4},
            }
        )

        self.assertEqual([4], self._ratings([theirs]))
        self.assertEqual(([], []), (body["updated_hashes"], body["not_updated_hashes"]))

    def test_malformed_bodies_are_refused(self) -> None:
        [photo] = self._photos(4)
        for body in (
            {"ratings": {photo.image_hash: 1}},
            {"rated_as": 4},
            {"ratings": {photo.image_hash: "1"}, "rated_as": 4},
            {"ratings": {photo.image_hash: True}, "rated_as": 4},
            {"ratings": {photo.image_hash: 2**31}, "rated_as": 4},
            {"ratings": [photo.image_hash], "rated_as": 4},
            {"ratings": {f"{photo.image_hash}\x00": 1}, "rated_as": 4},
            {"ratings": {photo.image_hash: 1}, "new_ratings": {}},
            {"ratings": {photo.image_hash: 1}, "new_ratings": {}, "rated_as": 4},
            {"ratings": {photo.image_hash: 1}, "new_ratings": {photo.image_hash: "4"}},
            {"ratings": {photo.image_hash: 1}, "new_ratings": 4},
        ):
            with self.subTest(body=body):
                response = self.client.post(URL, body, format="json")
                self.assertEqual(400, response.status_code)
        self.assertEqual([4], self._ratings([photo]))

    def test_only_the_restored_photos_are_written_to_their_files(self) -> None:
        self.user.save_metadata_to_disk = User.SaveMetadata.MEDIA_FILE
        self.user.save()
        photos = self._photos(-1, 2, 3)
        with patch("api.metadata.jobs.enqueue_task"):
            changed = self._favorite(photos)
        Photo.objects.filter(pk=photos[2].pk).update(rating=5)

        with patch("api.metadata.jobs.enqueue_task") as enqueue:
            self._undo(changed)

        enqueue.assert_called_once()
        func, photo_ids, use_sidecar = enqueue.call_args.args
        self.assertIs(write_photo_ratings, func)
        self.assertCountEqual([photos[0].pk, photos[1].pk], photo_ids)
        self.assertFalse(use_sidecar)
