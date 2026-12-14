from unittest.mock import patch

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.metadata import edits
from api.models import MetadataEdit, Photo, User
from api.tests.utils import create_test_photo, create_test_photos, create_test_user


class FavoritePhotosTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user1 = create_test_user(favorite_min_rating=1)
        self.user2 = create_test_user(favorite_min_rating=1)
        self.client.force_authenticate(user=self.user1)

    def test_tag_my_photos_as_favorite(self):
        photos = create_test_photos(number_of_photos=3, owner=self.user1)
        image_hashes = [p.image_hash for p in photos]

        payload = {"image_hashes": image_hashes, "favorite": True}
        headers = {"Content-Type": "application/json"}
        response = self.client.post(
            "/api/photosedit/favorite/", format="json", data=payload, headers=headers
        )
        data = response.json()

        self.assertTrue(data["status"])
        self.assertEqual(3, data["count"])
        self.assertEqual(3, len(data["updated_hashes"]))
        self.assertEqual(0, len(data["not_updated_hashes"]))

    def test_untag_my_photos_as_favorite(self):
        photos1 = create_test_photos(
            number_of_photos=1, owner=self.user1, rating=self.user1.favorite_min_rating
        )
        photos2 = create_test_photos(number_of_photos=2, owner=self.user1)
        image_hashes = [p.image_hash for p in photos1 + photos2]

        payload = {"image_hashes": image_hashes, "favorite": False}
        headers = {"Content-Type": "application/json"}
        response = self.client.post(
            "/api/photosedit/favorite/", format="json", data=payload, headers=headers
        )
        data = response.json()

        self.assertTrue(data["status"])
        self.assertEqual(1, data["count"])
        self.assertEqual(1, len(data["updated_hashes"]))
        self.assertEqual(2, len(data["not_updated_hashes"]))

    def test_the_answer_says_which_rating_each_changed_photo_had(self):
        self.user1.favorite_min_rating = 4
        self.user1.save()
        [five] = create_test_photos(number_of_photos=1, owner=self.user1, rating=5)
        [three] = create_test_photos(number_of_photos=1, owner=self.user1, rating=3)
        payload = {"image_hashes": [str(five.pk), three.image_hash]}

        removed = self.client.post(
            "/api/photosedit/favorite/", {**payload, "favorite": False}, format="json"
        ).json()
        added = self.client.post(
            "/api/photosedit/favorite/", {**payload, "favorite": True}, format="json"
        ).json()

        self.assertEqual({str(five.pk): 5}, removed["previous_ratings"])
        self.assertEqual(
            {str(five.pk): 0, three.image_hash: 3}, added["previous_ratings"]
        )
        self.assertEqual({str(five.pk): 0, three.image_hash: 3}, removed["new_ratings"])
        self.assertEqual({str(five.pk): 5, three.image_hash: 4}, added["new_ratings"])

    def test_one_new_rating_for_all_photos_is_also_given_as_a_number(self) -> None:
        photos = [
            *create_test_photos(number_of_photos=1, owner=self.user1, rating=5),
            *create_test_photos(number_of_photos=1, owner=self.user1, rating=1),
        ]
        hashes = [photo.image_hash for photo in photos]

        def favorite(value: bool) -> dict:
            return self.client.post(
                "/api/photosedit/favorite/",
                {"image_hashes": hashes, "favorite": value},
                format="json",
            ).json()

        removed, added, again = favorite(False), favorite(True), favorite(True)

        self.assertEqual(0, removed["new_rating"])
        self.assertEqual([5, 1], [added["new_ratings"][h] for h in hashes])
        self.assertNotIn("new_rating", added)
        self.assertEqual(added["new_ratings"], again["new_ratings"])
        self.assertEqual({}, again["previous_ratings"])

    def test_tag_photos_of_other_user_as_favorite(self):
        photos = create_test_photos(number_of_photos=2, owner=self.user2)
        image_hashes = [p.image_hash for p in photos]

        payload = {"image_hashes": image_hashes, "favorite": True}
        headers = {"Content-Type": "application/json"}
        response = self.client.post(
            "/api/photosedit/favorite/", format="json", data=payload, headers=headers
        )
        data = response.json()

        self.assertTrue(data["status"])
        self.assertEqual(0, data["count"])
        self.assertEqual(0, len(data["updated_hashes"]))
        # Photos not owned by user are treated as "missing" for security (no info leak)
        self.assertEqual(0, len(data["not_updated_hashes"]))

    @patch("api.views.photos.logger.warning", autospec=True)
    def test_tag_nonexistent_photo_as_favorite(self, logger):
        payload = {"image_hashes": ["nonexistent_photo"], "favorite": True}
        headers = {"Content-Type": "application/json"}
        response = self.client.post(
            "/api/photosedit/favorite/", format="json", data=payload, headers=headers
        )
        data = response.json()

        self.assertTrue(data["status"])
        self.assertEqual(0, data["count"])
        self.assertEqual(0, len(data["updated_hashes"]))
        self.assertEqual(0, len(data["not_updated_hashes"]))
        logger.assert_called_with(
            "Could not set photo %s to %s. It does not exist or is not owned by user.",
            "nonexistent_photo",
            "favorite",
        )


class FavoriteKeepsTheRatingTest(TestCase):
    def setUp(self) -> None:
        self.client = APIClient()
        self.user = create_test_user(favorite_min_rating=4)
        self.client.force_authenticate(user=self.user)

    def _photo(self, rating: int) -> Photo:
        return create_test_photo(owner=self.user, rating=rating)

    def _post(self, url: str, body: dict) -> None:
        response = self.client.post(url, body, format="json")
        self.assertEqual(200, response.status_code, response.content)

    def _favorite(self, photo: Photo, favorite: bool) -> int:
        body = {"image_hashes": [photo.image_hash], "favorite": favorite}
        self._post("/api/photosedit/favorite/", body)
        return self._rating(photo)

    def _rate(self, photo: Photo, rating: int) -> None:
        body = {"image_hashes": [photo.image_hash], "rating": rating}
        self._post("/api/photosedit/rating/", body)

    def _rescan(self, photo: Photo, rating: int) -> None:
        Photo.objects.filter(pk=photo.pk).update(rating=rating)

    def _edit(self, photo: Photo, old: object, new: object, field="rating") -> None:
        MetadataEdit.objects.create(
            photo=photo, user=self.user, field_name=field, old_value=old, new_value=new
        )

    def _rating(self, photo: Photo) -> int:
        return Photo.objects.get(pk=photo.pk).rating

    def test_toggling_twice_gives_every_rating_back(self) -> None:
        for rating in (-1, 0, 1, 2, 3, 4, 5, 99):
            with self.subTest(rating=rating):
                photo = self._photo(rating)
                is_favorite = rating >= 4

                turned = self._favorite(photo, not is_favorite)

                self.assertEqual(0 if is_favorite else 4, turned)
                self.assertEqual(rating, self._favorite(photo, is_favorite))
                self.assertEqual(turned, self._favorite(photo, not is_favorite))

    def test_the_rating_before_it_became_a_favorite_comes_back(self) -> None:
        photo = self._photo(2)
        self._favorite(photo, True)
        self._rate(photo, 5)

        self.assertEqual(2, self._favorite(photo, False))

    def test_the_rating_it_had_as_a_favorite_comes_back(self) -> None:
        photo = self._photo(5)
        self._favorite(photo, False)
        self._rate(photo, 1)

        self.assertEqual(5, self._favorite(photo, True))
        self.assertEqual(1, self._favorite(photo, False))

    def test_a_rating_the_file_got_since_is_not_undone(self) -> None:
        photo = self._photo(2)
        self._favorite(photo, True)
        self._rescan(photo, 5)
        self.assertEqual(0, self._favorite(photo, False))

        self._rescan(photo, 1)
        self.assertEqual(4, self._favorite(photo, True))

    def test_only_the_newest_edit_counts_when_the_file_changed(self) -> None:
        photo = self._photo(1)
        self._favorite(photo, True)
        self._rate(photo, 2)
        self._rescan(photo, 4)

        self.assertEqual(0, self._favorite(photo, False))

    def test_history_before_a_restore_from_the_file_does_not_count(self) -> None:
        photo = self._photo(2)
        self._favorite(photo, True)
        self._edit(photo, {"action": "revert_all"}, {"source": "embedded"}, "_all")

        self.assertEqual(0, self._favorite(photo, False))

    def test_edits_of_other_fields_do_not_count(self) -> None:
        photo = self._photo(2)
        self._favorite(photo, True)
        self._edit(photo, "", "a title", "title")

        self.assertEqual(2, self._favorite(photo, False))

    def test_a_history_that_is_not_a_rating_is_ignored(self) -> None:
        for old, expected in ((None, 0), ("2", 0), (True, 0), (2**40, 0), (3, 3)):
            with self.subTest(old=old):
                photo = self._photo(4)
                self._edit(photo, old, 4)

                self.assertEqual(expected, self._favorite(photo, False))

    def test_a_changed_threshold(self) -> None:
        photo = self._photo(3)
        self._favorite(photo, True)
        User.objects.filter(pk=self.user.pk).update(favorite_min_rating=3)
        self.client.force_authenticate(user=User.objects.get(pk=self.user.pk))

        self.assertEqual(0, self._favorite(photo, False))

    def test_every_photo_of_a_selection_gets_its_own_rating(self) -> None:
        rated = [self._photo(rating) for rating in (1, 2, 5)]
        select_all = {"select_all": True, "query": {"show_all_stack_photos": True}}

        self._post("/api/photosedit/favorite/", {**select_all, "favorite": True})
        self.assertEqual([4, 4, 5], [self._rating(photo) for photo in rated])
        self._post("/api/photosedit/favorite/", {**select_all, "favorite": False})
        self.assertEqual([1, 2, 0], [self._rating(photo) for photo in rated])
        self._post("/api/photosedit/favorite/", {**select_all, "favorite": True})
        self.assertEqual([4, 4, 5], [self._rating(photo) for photo in rated])

    def test_a_selection_is_rated_in_batches_without_a_query_per_photo(self) -> None:
        def queries(number_of_photos: int) -> int:
            photos = [self._photo(2) for _ in range(number_of_photos)]
            selected = Photo.objects.filter(pk__in=[photo.pk for photo in photos])
            edits.set_favorite(selected, True, self.user)
            with CaptureQueriesContext(connection) as captured:
                edits.set_favorite(selected, False, self.user)
            self.assertEqual({2}, {self._rating(photo) for photo in photos})
            return len(captured)

        self.assertEqual(queries(2), queries(12))
        with patch.object(edits, "RATINGS_PER_TRANSACTION", 5):
            queries(12)
