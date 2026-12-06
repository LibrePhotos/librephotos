from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase
from django.utils.dateparse import parse_datetime
from rest_framework.test import APIClient

from api.models import Photo, Thumbnail
from api.models.photo import restore_photos, trash_photos
from api.photos import files
from api.photos.selection import build_photo_queryset
from api.photos.trash_snapshot import digest_of, trashed_by
from api.tests.utils import create_test_photo, create_test_photos, create_test_user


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

    def listing(self, **params):
        response = self.client.get("/api/days/", {"in_trashcan": "true", **params})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def snapshot(self):
        return self.listing()["snapshot_at"]

    def committed_late(self, photo, listing):
        trash_photos(Photo.objects.filter(pk=photo.pk))
        stamped = parse_datetime(listing["snapshot_at"]) - timedelta(seconds=1)
        Photo.objects.filter(pk=photo.pk).update(trashed_at=stamped)

    def test_the_listing_digest_names_the_listed_photos(self):
        listing = self.listing()

        self.assertEqual(
            listing["snapshot_digest"], digest_of(p.pk for p in self.trashed)
        )
        self.assertNotIn("snapshot_digest", self.client.get("/api/days/").json())

    def test_a_trash_committed_late_into_a_restored_photos_place_is_refused(self):
        listing = self.listing()
        first, second = self.trashed
        restore_photos(Photo.objects.filter(pk=first.pk))
        self.committed_late(self.kept[0], listing)

        response = self.purge(
            expected_count=2,
            trashed_before=listing["snapshot_at"],
            expected_digest=listing["snapshot_digest"],
        )

        self.assertEqual(response.status_code, 409)
        entry = response.json()["errors"][0]
        self.assertEqual(entry["code"], "selection_changed")
        self.assertEqual(entry["count"], "2")
        self.assertEqual(
            entry["snapshot_digest"], digest_of([second.pk, self.kept[0].pk])
        )
        self.assertEqual(self.removed(), set())

    def test_the_count_alone_purges_a_trash_committed_late(self):
        listing = self.listing()
        restore_photos(Photo.objects.filter(pk=self.trashed[0].pk))
        self.committed_late(self.kept[0], listing)

        response = self.purge(expected_count=2, trashed_before=listing["snapshot_at"])

        self.assertEqual(response.status_code, 200)
        self.assertIn(self.kept[0].image_hash, self.removed())

    def test_a_purge_with_the_digest_a_409_named_takes_what_it_named(self):
        listing = self.listing()
        restore_photos(Photo.objects.filter(pk=self.trashed[0].pk))
        self.committed_late(self.kept[0], listing)
        refused = self.purge(
            expected_count=2,
            trashed_before=listing["snapshot_at"],
            expected_digest=listing["snapshot_digest"],
        ).json()["errors"][0]

        response = self.purge(
            expected_count=int(refused["count"]),
            trashed_before=refused["snapshot_at"],
            expected_digest=refused["snapshot_digest"],
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.removed(), {self.trashed[1].image_hash, self.kept[0].image_hash}
        )

    def test_an_unchanged_trash_with_deselected_photos_is_purged(self):
        listing = self.listing()

        response = self.purge(
            expected_count=1,
            excluded_hashes=[self.trashed[0].image_hash],
            trashed_before=listing["snapshot_at"],
            expected_digest=listing["snapshot_digest"],
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.removed(), {self.trashed[1].image_hash})

    def test_the_listing_and_the_purge_read_the_same_photos(self):
        create_test_photo(owner=self.user, in_trashcan=True, video=True)
        fileless = create_test_photo(owner=self.user, in_trashcan=True)
        fileless.main_file.delete()

        for media, query in (("all", {}), ("videos", {"video": True})):
            with self.subTest(media=media):
                listing = self.listing(media=media)
                purged = trashed_by(
                    build_photo_queryset(self.user, {**query, "in_trashcan": True}),
                    parse_datetime(listing["snapshot_at"]),
                )
                self.assertEqual(
                    listing["snapshot_digest"],
                    digest_of(purged.values_list("pk", flat=True)),
                )

    def test_a_photo_the_listing_leaves_out_is_neither_compared_nor_purged(self):
        def without_aspect_ratio(photo):
            Thumbnail.objects.filter(photo=photo).update(aspect_ratio=None)

        def without_main_file(photo):
            photo.main_file.delete()

        for unlisted, query in (
            (without_aspect_ratio, {}),
            (without_main_file, {"show_all_stack_photos": True}),
        ):
            with self.subTest(unlisted=unlisted.__name__):
                hidden = create_test_photo(owner=self.user, in_trashcan=True)
                unlisted(hidden)
                listing = self.listing(**query)

                response = self.purge(
                    query=query,
                    expected_count=sum(
                        day["numberOfItems"] for day in listing["results"]
                    ),
                    trashed_before=listing["snapshot_at"],
                    expected_digest=listing["snapshot_digest"],
                )

                self.assertEqual(response.status_code, 200, response.content)
                hidden.refresh_from_db()
                self.assertFalse(hidden.removed)
                Photo.objects.filter(pk=hidden.pk).update(in_trashcan=False)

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
