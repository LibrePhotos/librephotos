import json
import os
import tempfile
from datetime import UTC, datetime, timedelta
from unittest import mock

from django.test import TestCase

from api.directory_watcher.file_handlers import apply_device_timestamp_fallback
from api.metadata.datetime_rules import DEFAULT_RULES_PARAMS, CaptureTime
from api.metadata.photo_datetime import extract_date_time, reapply_date_rules
from api.models import File, Photo
from api.tests.utils import create_test_photo, create_test_user

COPIED = datetime(2024, 5, 4, 22, 30, tzinfo=UTC)
IN_BERLIN = COPIED + timedelta(hours=2)
FILE_TIME_RULE = 7


class FileTimeRuleTest(TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = os.path.join(folder.name, "IMG_1234.PNG")
        with open(self.path, "wb") as handle:
            handle.write(b"png")
        self.user = create_test_user(default_timezone="Europe/Berlin")
        photo = create_test_photo(owner=self.user)
        File.objects.filter(pk=photo.main_file.pk).update(path=self.path)
        Photo.objects.filter(pk=photo.pk).update(
            timestamp=None, exif_timestamp=None, exif_timestamp_source=None
        )
        self.photo = Photo.objects.get(pk=photo.pk)
        self.tags: dict[str, object] = {}
        reader = mock.patch(
            "api.metadata.photo_datetime.get_metadata",
            side_effect=lambda path, tags, sidecar_files: [
                self.tags.get(tag) for tag in tags
            ],
        )
        reader.start()
        self.addCleanup(reader.stop)

    def _modified(self, at: datetime) -> None:
        os.utime(self.path, (at.timestamp(), at.timestamp()))

    def _scan(self) -> Photo:
        extract_date_time(self.photo)
        self.photo = Photo.objects.get(pk=self.photo.pk)
        return self.photo

    def test_a_new_account_dates_an_undated_photo_by_its_file(self) -> None:
        self._modified(COPIED)

        photo = self._scan()

        self.assertEqual(IN_BERLIN, photo.exif_timestamp)
        self.assertEqual(120, photo.exif_timestamp_offset)
        self.assertEqual(FILE_TIME_RULE, photo.exif_timestamp_source)

    def test_it_is_the_last_rule(self) -> None:
        self.assertEqual(FILE_TIME_RULE, DEFAULT_RULES_PARAMS[-1]["id"])

    def test_a_later_write_to_the_file_does_not_move_the_photo(self) -> None:
        self._modified(COPIED)
        self._scan()
        self._modified(COPIED + timedelta(days=200))

        self.assertEqual(IN_BERLIN, self._scan().exif_timestamp)

    def test_an_earlier_file_time_is_taken(self) -> None:
        self._modified(COPIED)
        self._scan()
        self._modified(COPIED - timedelta(days=200))

        self.assertEqual(IN_BERLIN - timedelta(days=200), self._scan().exif_timestamp)

    def test_a_date_the_file_gets_later_wins(self) -> None:
        self._modified(COPIED)
        self._scan()
        self.tags = {"EXIF:DateTimeOriginal": "2025:01:02 03:04:05"}

        photo = self._scan()

        self.assertEqual(
            datetime(2025, 1, 2, 3, 4, 5, tzinfo=UTC), photo.exif_timestamp
        )

    def test_applying_the_rules_again_follows_a_new_time_zone(self) -> None:
        self._modified(COPIED)
        self._scan()
        self.user.default_timezone = "Asia/Tokyo"
        self.user.save(update_fields=["default_timezone"])
        self.photo = Photo.objects.get(pk=self.photo.pk)

        self.assertTrue(reapply_date_rules(self.photo))
        self.assertEqual(COPIED + timedelta(hours=9), self.photo.exif_timestamp)

    def test_applying_the_rules_again_keeps_the_time_before_a_later_write(
        self,
    ) -> None:
        self._modified(COPIED)
        self._scan()
        self._modified(COPIED + timedelta(days=200))

        self.assertFalse(reapply_date_rules(self.photo))
        self.assertEqual(IN_BERLIN, self.photo.exif_timestamp)

    def test_the_kept_time_follows_a_new_time_zone(self) -> None:
        self._modified(COPIED)
        self._scan()
        self._modified(COPIED + timedelta(days=200))
        self.user.default_timezone = "America/New_York"
        self.user.save(update_fields=["default_timezone"])
        self.photo = Photo.objects.get(pk=self.photo.pk)

        self.assertTrue(reapply_date_rules(self.photo))

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual(COPIED - timedelta(hours=4), photo.exif_timestamp)
        self.assertEqual(-240, photo.exif_timestamp_offset)
        self.assertEqual(FILE_TIME_RULE, photo.exif_timestamp_source)

    def test_a_new_time_zone_does_not_make_a_later_write_look_earlier(self) -> None:
        self._modified(COPIED)
        self._scan()
        self._modified(COPIED + timedelta(hours=1))
        self.user.default_timezone = "America/New_York"
        self.user.save(update_fields=["default_timezone"])
        self.photo = Photo.objects.get(pk=self.photo.pk)

        self.assertEqual(COPIED - timedelta(hours=4), self._scan().exif_timestamp)

    def test_the_time_the_uploading_device_states_beats_the_file_time(self) -> None:
        self._modified(COPIED)
        self._scan()
        on_device = datetime(2023, 3, 2, 10, 0, tzinfo=UTC)

        apply_device_timestamp_fallback(self.photo, CaptureTime(on_device, 60))

        self.assertEqual(on_device, Photo.objects.get(pk=self.photo.pk).exif_timestamp)

    def test_a_file_that_is_gone_gives_no_date(self) -> None:
        os.remove(self.path)

        self.assertIsNone(self._scan().exif_timestamp)

    def test_a_list_without_the_rule_leaves_the_photo_undated(self) -> None:
        self._modified(COPIED)
        self.user.datetime_rules = json.dumps(DEFAULT_RULES_PARAMS[:-1])
        self.user.save(update_fields=["datetime_rules"])
        self.photo = Photo.objects.get(pk=self.photo.pk)

        self.assertIsNone(self._scan().exif_timestamp)
