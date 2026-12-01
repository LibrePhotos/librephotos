from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from api.models import Photo
from api.models.photo import restore_photos, trash_photos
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

    def snapshot(self):
        response = self.client.get("/api/days/", {"in_trashcan": "true"})
        self.assertEqual(response.status_code, 200)
        return response.json()["snapshot_at"]

    def test_the_trash_listing_carries_a_snapshot_on_the_database_clock(self):
        self.assertIsNotNone(self.snapshot())
        self.assertNotIn("snapshot_at", self.client.get("/api/days/").json())

    def test_a_photo_restored_and_trashed_again_after_the_listing_survives(self):
        snapshot = self.snapshot()
        first, second = self.trashed
        restore_photos(Photo.objects.filter(pk=first.pk))
        trash_photos(Photo.objects.filter(pk=first.pk))

        response = self.purge(expected_count=1, trashed_before=snapshot)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 1)
        self.assertEqual(self.removed(), {second.image_hash})
        first.refresh_from_db()
        self.assertTrue(first.in_trashcan)
        self.assertFalse(first.removed)

    def test_a_swap_that_keeps_the_count_spares_the_newly_trashed_photo(self):
        snapshot = self.snapshot()
        restore_photos(Photo.objects.filter(pk=self.trashed[0].pk))
        trash_photos(Photo.objects.filter(pk=self.kept[0].pk))

        response = self.purge(expected_count=2, trashed_before=snapshot)

        self.assertEqual(response.status_code, 409)
        entry = response.json()["errors"][0]
        self.assertEqual(entry["count"], "2")
        self.assertIn("snapshot_at", entry)
        self.assertEqual(self.removed(), set())

    def test_a_purge_on_the_snapshot_a_409_named_takes_what_it_named(self):
        snapshot = self.snapshot()
        restore_photos(Photo.objects.filter(pk=self.trashed[0].pk))
        trash_photos(Photo.objects.filter(pk=self.kept[0].pk))
        entry = self.purge(expected_count=2, trashed_before=snapshot).json()
        refused = entry["errors"][0]

        response = self.purge(
            expected_count=int(refused["count"]), trashed_before=refused["snapshot_at"]
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.removed(), {self.trashed[1].image_hash, self.kept[0].image_hash}
        )

    def test_a_photo_trashed_after_the_listing_is_left_alone(self):
        snapshot = self.snapshot()
        trash_photos(Photo.objects.filter(pk=self.kept[0].pk))

        response = self.purge(expected_count=2, trashed_before=snapshot)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.removed(), {p.image_hash for p in self.trashed})

    def test_without_a_count_purges_what_the_query_matches(self):
        response = self.purge()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 2)
