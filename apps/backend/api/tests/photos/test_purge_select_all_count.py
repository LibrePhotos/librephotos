from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from api.models import Photo
from api.models.photo import trash_photos
from api.photos import files
from api.tests.utils import create_test_photos, create_test_user


class PurgeSelectAllCountTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = create_test_user()
        self.client.force_authenticate(user=self.user)
        self.trashed = create_test_photos(
            number_of_photos=2, owner=self.user, in_trashcan=True
        )
        self.kept = create_test_photos(number_of_photos=1, owner=self.user)

    def purge(self, **extra):
        payload = {"select_all": True, "query": {}, **extra}
        return self.client.delete(
            "/api/photosedit/delete/", format="json", data=payload
        )

    def removed(self):
        return set(
            Photo.objects.filter(owner=self.user, removed=True).values_list(
                "image_hash", flat=True
            )
        )

    def test_purges_the_trash_when_it_holds_the_count_the_user_confirmed(self):
        response = self.purge(expected_count=2)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 2)
        self.assertEqual(self.removed(), {p.image_hash for p in self.trashed})

    def test_refuses_when_a_photo_was_trashed_after_the_confirmation_count(self):
        trash_photos(Photo.objects.filter(pk=self.kept[0].pk))

        response = self.purge(expected_count=2)

        self.assertEqual(response.status_code, 409)
        entry = response.json()["errors"][0]
        self.assertEqual(entry["code"], "selection_changed")
        self.assertEqual(entry["count"], "3")
        self.assertEqual(self.removed(), set())

    def test_leaves_a_photo_trashed_while_the_purge_runs(self):
        late = self.kept[0]
        real = files.remove_photos

        def trash_during(photos, *args, **kwargs):
            trash_photos(Photo.objects.filter(pk=late.pk))
            return real(photos, *args, **kwargs)

        with patch("api.views.photos.remove_photos", side_effect=trash_during):
            response = self.purge(expected_count=2)

        self.assertEqual(response.status_code, 200)
        late.refresh_from_db()
        self.assertTrue(late.in_trashcan)
        self.assertFalse(late.removed)

    def test_without_a_count_purges_what_the_query_matches(self):
        response = self.purge()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 2)
