from __future__ import annotations

from typing import Any
from unittest import mock

from rest_framework.test import APIClient, APIRequestFactory

from api.editing import trims
from api.models import Photo, User
from api.serializers.photos import PhotoSummarySerializer, with_photo_summary_relations
from api.tests.editing.trimmed_video import TrimmedVideoTestCase
from api.tests.test_sync_api import PHOTOS_URL, sync_pull
from api.tests.utils import create_test_user
from api.thumbnails import render

PLACEHOLDERS = ("thumbhash", "dominantColor")


class TrimmedVideoPlaceholderTest(TrimmedVideoTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.recipient = create_test_user()
        self.photo.shared_to.add(self.recipient)
        render.calculate_dominant_color(self.photo.thumbnail)
        render.calculate_thumbhash(self.photo.thumbnail)
        self.assertIsNotNone(self.photo.thumbnail.thumbhash)

    def summary(self, viewer: User) -> dict[str, Any]:
        request = APIRequestFactory().get("/")
        request.user = viewer
        photos = with_photo_summary_relations(Photo.objects.filter(pk=self.photo.pk))
        rows = PhotoSummarySerializer(
            photos, many=True, context={"request": request}
        ).data
        return dict(rows[0])

    def synced(self, viewer: User) -> dict[str, Any]:
        client = APIClient()
        client.force_authenticate(user=viewer)
        items, _tombstones, _cursor = sync_pull(client, PHOTOS_URL)
        return next(item for item in items if item["id"] == str(self.photo.pk))

    def assertShown(self, viewer: User, shown: bool) -> None:
        summary = self.summary(viewer)
        synced = self.synced(viewer)
        for field in PLACEHOLDERS:
            with self.subTest(field=field):
                self.assertEqual(bool(summary[field]), shown, summary)
        for field in ("thumbhash", "dominant_color"):
            with self.subTest(field=field, feed=True):
                self.assertEqual(bool(synced[field]), shown, synced)

    def test_others_get_no_placeholder_until_the_cut_has_thumbnails(self):
        self.trim(2.5, 6.0)
        self.assertShown(self.recipient, False)
        self.assertShown(self.owner, True)
        self.run_queued()
        self.assertShown(self.recipient, True)

    def test_others_get_no_placeholder_while_the_thumbnails_show_cut_away_footage(
        self,
    ):
        self.trim(2.5, 6.0)
        with mock.patch.object(
            render, "regenerate_thumbnails", side_effect=OSError("disk full")
        ):
            self.run_queued()
        self.assertShown(self.recipient, False)
        self.assertShown(self.owner, True)
        self.photo.thumbnail.refresh_from_db()
        render.regenerate_thumbnails(self.photo.thumbnail)
        self.assertShown(self.recipient, True)

    def test_an_untrimmed_video_keeps_its_placeholder(self):
        self.assertShown(self.recipient, True)
        self.trim(2.5, 6.0)
        self.run_queued()
        self.revert()
        self.assertShown(self.recipient, True)
        self.assertIs(trims.hides_footage(self.photo, thumbnails=True), False)
