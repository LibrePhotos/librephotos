from __future__ import annotations

import datetime
from unittest import mock

from api.jobs import upload_import
from api.metadata.photo_datetime import extract_date_time, reapply_date_rules
from api.models import Movie, Photo, User
from api.movies import exports
from api.tests.metadata.exiftool_harness import RealExifToolTestCase
from api.tests.movies.fixtures import MovieTestCase

EXPORTED_AT = datetime.datetime(2026, 12, 18, 9, 30, tzinfo=datetime.UTC)
BERLIN_WALL_CLOCK = datetime.datetime(2026, 12, 18, 10, 30, tzinfo=datetime.UTC)
CREATION_DATE_RULE = 17


class MovieExportDateTest(MovieTestCase, RealExifToolTestCase):
    def setUp(self) -> None:
        super().setUp()
        User.objects.filter(pk=self.user.pk).update(default_timezone="Europe/Berlin")
        self.user.refresh_from_db()
        patcher = mock.patch("api.movies.exports.enqueue_task")
        self.import_task = patcher.start()
        self.addCleanup(patcher.stop)

    def export(self, title: str = "Summer") -> Photo:
        created = self.create([self.red, self.still], title=title)
        response = self.client.post(
            f"/api/movies/{created['id']}/export/",
            {"base_version": created["version"]},
            format="multipart",
        )
        self.assertEqual(response.status_code, 202, response.content)
        movie = Movie.objects.get(pk=created["id"])
        with mock.patch("django.utils.timezone.now", return_value=EXPORTED_AT):
            exports.export_movie(
                str(movie.pk), movie.export_version or 0, movie.export_job_id
            )
        movie.refresh_from_db()
        assert movie.export_photo is not None
        return Photo.objects.get(pk=movie.export_photo.pk)

    def assertDatedAtTheExport(self, photo: Photo) -> None:
        self.assertEqual(
            (
                photo.exif_timestamp,
                photo.exif_timestamp_offset,
                photo.exif_timestamp_source,
                photo.timestamp,
            ),
            (BERLIN_WALL_CLOCK, 60, CREATION_DATE_RULE, None),
        )

    def run_import_task(self) -> None:
        args, kwargs = self.import_task.call_args
        steps = tuple(
            (stage, step)
            for stage, step in upload_import.UPLOAD_STEPS
            if stage in ("media", "date")
        )
        with mock.patch.object(upload_import, "UPLOAD_STEPS", steps):
            args[0](*args[1:], **kwargs)

    def test_the_movie_is_dated_in_the_owners_zone_when_its_row_commits(self):
        self.assertDatedAtTheExport(self.export())

    def test_the_import_task_keeps_the_date(self):
        photo = self.export()
        self.run_import_task()
        photo.refresh_from_db()
        self.assertIsNotNone(photo.metadata_read_at)
        self.assertDatedAtTheExport(photo)

    def test_a_rescan_of_the_file_keeps_the_date(self):
        photo = self.export()
        self.run_import_task()
        rescanned = Photo.objects.get(pk=photo.pk)
        extract_date_time(rescanned, commit=True)
        self.assertFalse(reapply_date_rules(Photo.objects.get(pk=photo.pk)))
        self.assertDatedAtTheExport(Photo.objects.get(pk=photo.pk))

    def test_a_date_in_the_title_does_not_date_the_movie(self):
        photo = self.export("2019-05-03 Trip")
        self.run_import_task()
        photo.refresh_from_db()
        self.assertDatedAtTheExport(photo)
