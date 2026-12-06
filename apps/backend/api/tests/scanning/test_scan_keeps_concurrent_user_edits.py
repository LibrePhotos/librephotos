import datetime
import uuid
from collections.abc import Callable
from unittest.mock import patch

from django.test import TestCase

from api.directory_watcher.file_handlers import _read_metadata
from api.geocode import photo_location
from api.metadata import edits
from api.metadata.datetime_rules import CaptureTime
from api.metadata.photo_reader import EXIF_VALUE_NAMES
from api.models import Photo
from api.models.photo import CategorySource, LocationSource
from api.tests.utils import create_test_photo, create_test_user

FILE_POSITION = (50.0, 8.0)
USER_POSITION = (1.5, 2.5)
FILE_DATE = datetime.datetime(2019, 6, 7, 8, 9, tzinfo=datetime.UTC)
USER_DATE = datetime.datetime(2001, 2, 3, 4, 5, tzinfo=datetime.UTC)


class ScanKeepsConcurrentUserEditsTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user)
        self.during_file_read: Callable[[], None] = lambda: None
        self.during_date_read: Callable[[], None] = lambda: None

    def file_values(self, photo: Photo) -> dict[str, object]:
        self.during_file_read()
        values: dict[str, object] = dict.fromkeys(EXIF_VALUE_NAMES)
        values["gps_latitude"], values["gps_longitude"] = FILE_POSITION
        return values

    def file_date(self, photo: Photo) -> CaptureTime:
        self.during_date_read()
        return CaptureTime(FILE_DATE, 120, 1)

    def scan(self, photo: Photo) -> Photo:
        assert photo.main_file is not None
        with (
            patch(
                "api.metadata.photo_reader.read_file_values",
                side_effect=self.file_values,
            ),
            patch(
                "api.metadata.photo_datetime._capture_time_from_file",
                side_effect=self.file_date,
            ),
            patch("api.classification.screenshots.classify", return_value=True),
        ):
            _read_metadata(
                photo,
                photo.main_file.path,
                str(uuid.uuid4()),
                datetime.datetime.now(),
            )
        return Photo.objects.get(pk=self.photo.pk)

    def scan_view(self) -> Photo:
        return Photo.objects.select_related("main_file", "owner").get(pk=self.photo.pk)

    def user_sets_location(self) -> None:
        with patch("api.metadata.edits.reverse_geocode", return_value=None):
            edits.set_location(
                Photo.objects.get(pk=self.photo.pk), *USER_POSITION, self.user
            )

    def user_clears_location(self) -> None:
        edits.set_location(Photo.objects.get(pk=self.photo.pk), None, None, self.user)

    def user_sets_date(self) -> None:
        edits.set_capture_time(
            Photo.objects.get(pk=self.photo.pk), USER_DATE, self.user
        )

    def user_marks_as_photo(self) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(
            is_screenshot=False,
            is_document=False,
            category_source=CategorySource.USER,
        )

    def assert_user_position(self, photo: Photo) -> None:
        self.assertEqual(USER_POSITION, (photo.exif_gps_lat, photo.exif_gps_lon))
        self.assertEqual(LocationSource.USER, photo.location_source)

    def assert_user_date(self, photo: Photo) -> None:
        self.assertEqual(USER_DATE, photo.timestamp)
        self.assertEqual(USER_DATE, photo.exif_timestamp)
        self.assertIsNone(photo.exif_timestamp_offset)
        self.assertIsNone(photo.exif_timestamp_source)

    def test_location_set_while_the_file_is_read_stays(self) -> None:
        photo = self.scan_view()
        self.during_file_read = self.user_sets_location

        self.assert_user_position(self.scan(photo))

    def test_location_cleared_while_the_file_is_read_stays_cleared(self) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(
            exif_gps_lat=FILE_POSITION[0],
            exif_gps_lon=FILE_POSITION[1],
            location_source=LocationSource.FILE,
        )
        photo = self.scan_view()
        self.during_file_read = self.user_clears_location

        scanned = self.scan(photo)

        self.assertEqual((None, None), (scanned.exif_gps_lat, scanned.exif_gps_lon))
        self.assertEqual(LocationSource.USER, scanned.location_source)

    def test_location_set_while_the_date_is_read_stays(self) -> None:
        photo = self.scan_view()
        self.during_date_read = self.user_sets_location

        self.assert_user_position(self.scan(photo))

    def test_date_set_while_the_file_is_read_stays(self) -> None:
        photo = self.scan_view()
        self.during_file_read = self.user_sets_date

        self.assert_user_date(self.scan(photo))

    def test_date_set_while_the_date_is_read_stays(self) -> None:
        photo = self.scan_view()
        self.during_date_read = self.user_sets_date

        scanned = self.scan(photo)

        self.assert_user_date(scanned)
        self.assertEqual(USER_DATE, photo.exif_timestamp)

    def test_category_set_while_the_file_is_read_stays(self) -> None:
        photo = self.scan_view()
        self.during_file_read = self.user_marks_as_photo

        scanned = self.scan(photo)

        self.assertFalse(scanned.is_screenshot)
        self.assertEqual(CategorySource.USER, scanned.category_source)

    def test_location_set_after_the_scan_reread_it_stays(self) -> None:
        photo = self.scan_view()
        reread = photo_location._stored_location

        def reread_then_user_moves(target: Photo) -> dict[str, object]:
            stored = reread(target)
            if not hasattr(self, "moved"):
                self.moved = True
                self.user_sets_location()
            return stored

        with patch(
            "api.geocode.photo_location._stored_location",
            side_effect=reread_then_user_moves,
        ):
            scanned = self.scan(photo)

        self.assert_user_position(scanned)

    def test_the_same_date_set_again_keeps_no_offset(self) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(
            timestamp=USER_DATE, exif_timestamp=USER_DATE, exif_timestamp_offset=120
        )
        photo = self.scan_view()
        self.during_file_read = self.user_sets_date

        self.assert_user_date(self.scan(photo))

    def test_without_edits_the_scan_takes_the_file(self) -> None:
        scanned = self.scan(self.scan_view())

        self.assertEqual(FILE_POSITION, (scanned.exif_gps_lat, scanned.exif_gps_lon))
        self.assertEqual(LocationSource.FILE, scanned.location_source)
        self.assertEqual(FILE_DATE, scanned.exif_timestamp)
        self.assertEqual(120, scanned.exif_timestamp_offset)
        self.assertTrue(scanned.is_screenshot)
