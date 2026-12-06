import datetime
import hashlib
import io
import json
import tempfile
from collections.abc import Callable
from unittest.mock import patch

from django.http import HttpResponse
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from api.directory_watcher.file_handlers import apply_device_timestamp_fallback
from api.jobs import upload_import
from api.jobs.upload_import import UploadedPhoto
from api.metadata.datetime_rules import CaptureTime
from api.models import Photo
from api.tests.queue_recorder import run_queued
from api.tests.utils import ONE_PIXEL_PNG, create_test_photo, create_test_user

UTC = datetime.UTC
WALL_CLOCK = datetime.datetime(2025, 10, 11, 21, 30, tzinfo=UTC)
DESKTOP = {"device_modified_at": "2025-10-11T21:30:00-07:00"}
PHONE = {"device_created_at": "1760243400000", "device_tz_offset": "-420"}


class UploadDeviceTimeQueueTest(TestCase):
    def setUp(self) -> None:
        scan_dir = tempfile.TemporaryDirectory()
        self.addCleanup(scan_dir.cleanup)
        self.user = create_test_user(scan_directory=scan_dir.name)
        self.photo: Photo = create_test_photo(owner=self.user)
        self.client = APIClient()
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.user)}"
        )
        self.imported: list[UploadedPhoto] = []
        for patcher in (
            patch("api.views.upload.is_valid_media", return_value=True),
            patch("api.views.upload.create_new_image", return_value=self.photo),
            patch.object(
                upload_import,
                "UPLOAD_STEPS",
                (("media", self.imported.append), ("date", self.date_step())),
            ),
            patch(
                "api.metadata.photo_datetime.get_metadata",
                side_effect=lambda path, tags, **kwargs: [None] * len(tags),
            ),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def date_step(self) -> Callable[[UploadedPhoto], None]:
        def step(upload: UploadedPhoto) -> None:
            apply_device_timestamp_fallback(upload.photo, upload.device_time)

        return step

    def upload(self, **fields: str) -> HttpResponse:
        size = len(ONE_PIXEL_PNG)
        staged = self.client.post(
            "/api/upload/",
            {"file": io.BytesIO(ONE_PIXEL_PNG)},
            HTTP_CONTENT_RANGE=f"bytes 0-{size - 1}/{size}",
        )
        return self.client.post(
            "/api/upload/complete/",
            {
                "upload_id": json.loads(staged.content)["upload_id"],
                "md5": hashlib.md5(ONE_PIXEL_PNG).hexdigest(),
                "filename": "shot.png",
                **fields,
            },
        )

    def assert_date_reaches_the_import(self, fields: dict[str, str]) -> None:
        response = self.upload(**fields)

        self.assertEqual(200, response.status_code, response.content)
        run_queued()
        [imported] = self.imported
        self.assertEqual(CaptureTime(WALL_CLOCK, -420), imported.device_time)
        self.photo.refresh_from_db()
        self.assertEqual(WALL_CLOCK, self.photo.exif_timestamp)

    def test_the_desktop_backup_sends_a_modification_time(self) -> None:
        self.assert_date_reaches_the_import(DESKTOP)

    def test_the_phone_sends_a_creation_time_and_an_offset(self) -> None:
        self.assert_date_reaches_the_import(PHONE)

    def test_an_upload_without_a_device_time_is_still_imported(self) -> None:
        response = self.upload()

        self.assertEqual(200, response.status_code, response.content)
        run_queued()
        [imported] = self.imported
        self.assertIsNone(imported.device_time)
