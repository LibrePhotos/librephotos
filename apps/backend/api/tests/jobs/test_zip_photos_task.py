"""Characterization tests for api.photos.zip_downloads.zip_photos_task.

These pin the CURRENT observable behavior of the download-zip background task
before it is refactored.  They deliberately assert what the code does today,
including a couple of quirks that are called out in the comments.

The task only duck-types the photo/file objects it walks (``main_file``,
``files.all()``, ``stacks.filter(...)``, ``embedded_media``), so the tests use
lightweight fakes plus real files on disk instead of building deep ORM graphs.
The LongRunningJob is a real DB row because the task loads it by job_id.
"""

import os
import shutil
import tempfile
import time
import zipfile
from unittest.mock import MagicMock, patch

from django.db import OperationalError
from django.test import TestCase, override_settings

from api.models.file import File
from api.models.long_running_job import LongRunningJob
from api.photos.zip_downloads import FILES_NOT_FOUND, zip_photos_task
from api.tests.utils import create_test_user


class FakeRelated:
    """Stands in for a related manager (``files``, ``embedded_media``)."""

    def __init__(self, items=None, raises=None):
        self._items = list(items or [])
        self._raises = raises

    def all(self):
        if self._raises:
            raise self._raises
        return list(self._items)

    def exists(self):
        if self._raises:
            raise self._raises
        return bool(self._items)


class FakeFile:
    """Stands in for api.models.file.File."""

    def __init__(self, path, embedded_media=None, embedded_raises=None, type=None):
        self.path = path
        self.type = type
        self.embedded_media = FakeRelated(embedded_media, raises=embedded_raises)


class FakeStack:
    def __init__(self, photos):
        self.photos = FakeRelated(photos)


class FakeStacks:
    """Stands in for ``photo.stacks`` (only ``.filter()`` is used)."""

    def __init__(self, stacks=None, raises=None):
        self._stacks = list(stacks or [])
        self._raises = raises

    def filter(self, **kwargs):
        if self._raises:
            raise self._raises
        return self

    def prefetch_related(self, *args, **kwargs):
        return list(self._stacks)

    def __iter__(self):
        return iter(self._stacks)


class FakePhoto:
    def __init__(self, main_file=None, files=None, stacks=None):
        self.image_hash = "fakehash"
        self.owner_id = None
        self.main_file = main_file
        self.files = FakeRelated(files)
        self.stacks = stacks if stacks is not None else FakeStacks()


class ZipPhotosTaskTestBase(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.media_root = tempfile.mkdtemp(prefix="lp-crap-u0-media-")
        self.source_dir = tempfile.mkdtemp(prefix="lp-crap-u0-src-")
        self.addCleanup(shutil.rmtree, self.media_root, ignore_errors=True)
        self.addCleanup(shutil.rmtree, self.source_dir, ignore_errors=True)

        # django-q scheduling must not hit the broker/DB scheduler.
        schedule_patcher = patch("api.photos.zip_downloads.schedule_once")
        self.mock_schedule = schedule_patcher.start()
        self.addCleanup(schedule_patcher.stop)

        logger_patcher = patch("api.photos.zip_downloads.logger")
        self.mock_logger = logger_patcher.start()
        self.addCleanup(logger_patcher.stop)

    def make_job(self):
        return LongRunningJob.create_job(
            user=self.user, job_type=LongRunningJob.JOB_DOWNLOAD_PHOTOS
        )

    def write_source(self, relative_path, content=b"data"):
        full_path = os.path.join(self.source_dir, relative_path)
        os.makedirs(os.path.dirname(full_path), exist_ok=True)
        with open(full_path, "wb") as handle:
            handle.write(content)
        return full_path

    def run_task(self, photos, filename="download.zip", job=None):
        job = job or self.make_job()
        with override_settings(MEDIA_ROOT=self.media_root):
            result = zip_photos_task(
                job_id=job.job_id, user=self.user, photos=photos, filename=filename
            )
        job.refresh_from_db()
        return result, job

    def zip_names(self, zip_path):
        with zipfile.ZipFile(zip_path) as zf:
            return sorted(zf.namelist())


class ZipPhotosTaskHappyPathTest(ZipPhotosTaskTestBase):
    def test_writes_zip_and_returns_output_path(self):
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg", b"aaa")))

        result, job = self.run_task([photo], filename="out.zip")

        expected = os.path.join(self.media_root, "zip", "out.zip")
        self.assertEqual(result, expected)
        self.assertTrue(os.path.exists(expected))
        self.assertEqual(self.zip_names(expected), ["a.jpg"])
        with zipfile.ZipFile(expected) as zf:
            self.assertEqual(zf.read("a.jpg"), b"aaa")

    def test_creates_zip_output_directory_when_missing(self):
        self.assertFalse(os.path.exists(os.path.join(self.media_root, "zip")))
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))

        self.run_task([photo])

        self.assertTrue(os.path.isdir(os.path.join(self.media_root, "zip")))

    def test_job_is_started_completed_and_progress_tracked(self):
        photos = [
            FakePhoto(main_file=FakeFile(self.write_source("a.jpg"))),
            FakePhoto(main_file=FakeFile(self.write_source("b.jpg"))),
        ]

        _, job = self.run_task(photos)

        self.assertIsNotNone(job.started_at)
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)
        self.assertEqual(job.progress_current, 2)
        self.assertEqual(job.progress_target, 2)

    def test_schedules_deletion_one_day_later(self):
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))

        self.run_task([photo], filename="later.zip")

        self.assertEqual(self.mock_schedule.call_count, 1)
        args, kwargs = self.mock_schedule.call_args
        self.assertEqual(args[0], "api.photos.zip_downloads.delete_zip_file")
        self.assertEqual(args[1], "later.zip")
        self.assertIn("at", kwargs)

    def test_main_file_and_files_are_both_included(self):
        main = FakeFile(self.write_source("main.jpg"))
        sidecar = FakeFile(self.write_source("main.jpg.xmp"))
        photo = FakePhoto(main_file=main, files=[sidecar])

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["main.jpg", "main.jpg.xmp"])

    def test_photo_without_main_file_uses_files_only(self):
        photo = FakePhoto(main_file=None, files=[FakeFile(self.write_source("f.jpg"))])

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["f.jpg"])

    def test_an_empty_photo_list_fails_and_leaves_no_archive(self):
        result, job = self.run_task([], filename="empty.zip")

        self.assertIsNone(result)
        self.assertTrue(job.failed)
        self.assertEqual(os.listdir(os.path.join(self.media_root, "zip")), [])

    def test_leaves_no_partial_file_behind(self):
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))

        result, _ = self.run_task([photo], filename="out.zip")

        self.assertEqual(os.listdir(os.path.dirname(result)), ["out.zip"])

    def test_removes_day_old_archives_left_by_a_killed_worker(self):
        zip_dir = os.path.join(self.media_root, "zip")
        os.makedirs(zip_dir)
        two_days_ago = time.time() - 2 * 24 * 60 * 60
        for name, modified in (
            ("killed.zip.part", two_days_ago),
            ("running.zip.part", None),
            ("killed_before_its_delete_was_scheduled.zip", two_days_ago),
            ("just_finished.zip", None),
        ):
            path = os.path.join(zip_dir, name)
            with open(path, "wb") as handle:
                handle.write(b"x")
            if modified:
                os.utime(path, (modified, modified))
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))

        self.run_task([photo], filename="out.zip")

        self.assertEqual(
            sorted(os.listdir(zip_dir)),
            ["just_finished.zip", "out.zip", "running.zip.part"],
        )


class ZipPhotosTaskDeduplicationTest(ZipPhotosTaskTestBase):
    def test_same_path_added_only_once(self):
        shared = FakeFile(self.write_source("shared.jpg"))
        photo_a = FakePhoto(main_file=shared)
        photo_b = FakePhoto(main_file=shared)

        result, _ = self.run_task([photo_a, photo_b])

        self.assertEqual(self.zip_names(result), ["shared.jpg"])

    def test_main_file_also_present_in_files_is_added_once(self):
        f = FakeFile(self.write_source("dup.jpg"))
        photo = FakePhoto(main_file=f, files=[f])

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["dup.jpg"])

    def test_same_basename_different_directories_gets_counter_suffix(self):
        a = FakeFile(self.write_source(os.path.join("one", "img.jpg"), b"one"))
        b = FakeFile(self.write_source(os.path.join("two", "img.jpg"), b"two"))

        result, _ = self.run_task([FakePhoto(main_file=a), FakePhoto(main_file=b)])

        self.assertEqual(self.zip_names(result), ["img.jpg", "img_1.jpg"])
        with zipfile.ZipFile(result) as zf:
            self.assertEqual(zf.read("img.jpg"), b"one")
            self.assertEqual(zf.read("img_1.jpg"), b"two")

    def test_three_colliding_basenames_increment_counter(self):
        files = [
            FakeFile(self.write_source(os.path.join(d, "img.jpg")))
            for d in ("one", "two", "three")
        ]

        result, _ = self.run_task([FakePhoto(main_file=f) for f in files])

        self.assertEqual(self.zip_names(result), ["img.jpg", "img_1.jpg", "img_2.jpg"])


class ZipPhotosTaskSidecarTest(ZipPhotosTaskTestBase):
    """The XMP sidecars on disk go in with their files, attached or not."""

    def test_a_sidecar_the_scan_has_not_attached_is_included(self):
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))
        self.write_source("a.jpg.xmp", b"<x:xmpmeta/>")

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["a.jpg", "a.jpg.xmp"])
        with zipfile.ZipFile(result) as zf:
            self.assertEqual(zf.read("a.jpg.xmp"), b"<x:xmpmeta/>")

    def test_the_sidecar_of_a_raw_variant_is_included(self):
        raw = FakeFile(self.write_source("IMG.CR2"), type=File.RAW_FILE)
        photo = FakePhoto(main_file=FakeFile(self.write_source("IMG.jpg")), files=[raw])
        self.write_source("IMG.CR2.xmp")

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["IMG.CR2", "IMG.CR2.xmp", "IMG.jpg"])

    def test_an_attached_sidecar_goes_in_once(self):
        sidecar = FakeFile(self.write_source("a.jpg.xmp"), type=File.METADATA_FILE)
        # Listed before the media file it describes.
        photo = FakePhoto(
            main_file=FakeFile(self.write_source("a.jpg")), files=[sidecar]
        )

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["a.jpg", "a.jpg.xmp"])

    def test_an_attached_sidecar_named_after_no_file_is_included(self):
        edit = FakeFile(self.write_source("a.edit.xmp"), type=File.METADATA_FILE)
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")), files=[edit])

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["a.edit.xmp", "a.jpg"])

    def test_sidecars_follow_a_renamed_file(self):
        first = FakeFile(self.write_source(os.path.join("one", "img.jpg"), b"one"))
        second = FakeFile(self.write_source(os.path.join("two", "img.jpg"), b"two"))
        for folder in ("one", "two"):
            self.write_source(os.path.join(folder, "img.xmp"), folder.encode())
        self.write_source(os.path.join("two", "img.jpg.xmp"), b"two, digiKam")

        result, _ = self.run_task(
            [FakePhoto(main_file=first), FakePhoto(main_file=second)]
        )

        self.assertEqual(
            self.zip_names(result),
            ["img.jpg", "img.xmp", "img_1.jpg", "img_1.jpg.xmp", "img_1.xmp"],
        )
        with zipfile.ZipFile(result) as zf:
            self.assertEqual(zf.read("img_1.xmp"), b"two")
            self.assertEqual(zf.read("img_1.jpg.xmp"), b"two, digiKam")

    def test_a_sidecar_shared_by_two_photos_goes_in_once(self):
        photos = [
            FakePhoto(main_file=FakeFile(self.write_source(name)))
            for name in ("IMG.jpg", "IMG.png")
        ]
        self.write_source("IMG.xmp")

        result, _ = self.run_task(photos)

        self.assertEqual(self.zip_names(result), ["IMG.jpg", "IMG.png", "IMG.xmp"])


class ZipPhotosTaskSkipTest(ZipPhotosTaskTestBase):
    def test_missing_file_on_disk_is_skipped_with_warning(self):
        present = FakeFile(self.write_source("present.jpg"))
        missing = FakeFile(os.path.join(self.source_dir, "gone.jpg"))

        result, job = self.run_task([FakePhoto(main_file=present, files=[missing])])

        self.assertEqual(self.zip_names(result), ["present.jpg"])
        self.assertTrue(self.mock_logger.warning.called)
        self.assertIn("File not found", self.mock_logger.warning.call_args[0][0])
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)
        self.assertEqual(job.result["files_included"], 1)
        self.assertEqual(job.result["files_total"], 2)
        self.assertEqual(job.result["error_count"], 1)
        self.assertEqual(job.result["status"], "partial_failure")
        self.assertIn("gone.jpg", job.result["errors"][0])

    def test_a_complete_archive_reports_its_files_and_no_error(self):
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))
        self.write_source("a.jpg.xmp")

        _, job = self.run_task([photo])

        self.assertEqual(job.result, {"files_included": 2, "files_total": 2})

    def test_a_missing_file_two_photos_share_counts_once(self):
        missing = FakeFile(os.path.join(self.source_dir, "gone.jpg"))
        present = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))

        _, job = self.run_task(
            [present, FakePhoto(main_file=missing), FakePhoto(main_file=missing)]
        )

        self.assertEqual(job.result["files_total"], 2)

    def test_a_photo_whose_files_were_detached_counts_as_missing(self):
        present = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))

        _, job = self.run_task([present, FakePhoto()])

        self.assertEqual(job.result["files_included"], 1)
        self.assertEqual(job.result["files_total"], 2)

    def test_no_file_at_all_fails_with_the_reason_and_leaves_no_archive(self):
        gone = [
            FakePhoto(main_file=FakeFile(os.path.join(self.source_dir, name)))
            for name in ("a.jpg", "b.jpg")
        ]

        result, job = self.run_task(gone)

        self.assertIsNone(result)
        self.assertTrue(job.failed)
        self.assertEqual(job.result["reason"], FILES_NOT_FOUND)
        self.assertEqual(job.result["files_included"], 0)
        self.assertEqual(job.result["files_total"], 2)
        self.assertEqual(os.listdir(os.path.join(self.media_root, "zip")), [])
        self.mock_schedule.assert_not_called()

    def test_the_end_is_not_stored_without_its_reason(self):
        gone = FakePhoto(main_file=FakeFile(os.path.join(self.source_dir, "a.jpg")))
        store = LongRunningJob._merge_result
        ended = []

        def break_off_once(job, update):
            ended.append(update)
            if len(ended) == 1:
                raise OperationalError("connection lost")
            store(job, update)

        with patch.object(LongRunningJob, "_merge_result", break_off_once):
            _, job = self.run_task([gone])

        self.assertEqual(ended[0]["reason"], FILES_NOT_FOUND)
        self.assertTrue(job.failed)
        self.assertEqual(job.result["status"], "failed")
        self.assertEqual(job.result["error"], "connection lost")

    def test_a_sidecar_without_its_photo_is_not_a_download(self):
        sidecar = FakeFile(self.write_source("a.xmp"), type=File.METADATA_FILE)
        gone = FakeFile(os.path.join(self.source_dir, "a.jpg"))

        _, job = self.run_task([FakePhoto(main_file=gone, files=[sidecar])])

        self.assertTrue(job.failed)
        self.assertEqual(job.result["reason"], FILES_NOT_FOUND)

    def test_file_with_empty_path_is_skipped(self):
        photo = FakePhoto(
            main_file=FakeFile(""),
            files=[FakeFile(self.write_source("ok.jpg"))],
        )

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["ok.jpg"])
        self.assertFalse(self.mock_logger.warning.called)

    def test_none_entry_in_files_is_skipped(self):
        photo = FakePhoto(
            main_file=None, files=[None, FakeFile(self.write_source("ok.jpg"))]
        )

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["ok.jpg"])


class ZipPhotosTaskEmbeddedMediaTest(ZipPhotosTaskTestBase):
    def test_embedded_media_of_main_file_is_included(self):
        video = FakeFile(self.write_source("live.mov"))
        main = FakeFile(self.write_source("live.jpg"), embedded_media=[video])

        result, _ = self.run_task([FakePhoto(main_file=main)])

        self.assertEqual(self.zip_names(result), ["live.jpg", "live.mov"])

    def test_embedded_media_error_skips_that_file_but_keeps_others(self):
        # The ``except: continue`` inside the embedded-media loop only skips
        # collecting variants; the offending file itself is still zipped later.
        boom = FakeFile(
            self.write_source("boom.jpg"), embedded_raises=OperationalError("db down")
        )
        ok = FakeFile(self.write_source("ok.jpg"))

        result, job = self.run_task([FakePhoto(main_file=boom, files=[ok])])

        self.assertEqual(self.zip_names(result), ["boom.jpg", "ok.jpg"])
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)


class ZipPhotosTaskStacksTest(ZipPhotosTaskTestBase):
    def test_variant_stack_members_are_included(self):
        raw = FakeFile(self.write_source("shot.dng"))
        stack_photo = FakePhoto(main_file=raw)
        jpeg = FakeFile(self.write_source("shot.jpg"))
        photo = FakePhoto(main_file=jpeg, stacks=FakeStacks([FakeStack([stack_photo])]))

        result, _ = self.run_task([photo])

        self.assertEqual(self.zip_names(result), ["shot.dng", "shot.jpg"])

    def test_stack_filter_is_restricted_to_variant_stack_types(self):
        stacks = FakeStacks()
        stacks.filter = MagicMock(return_value=stacks)
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")), stacks=stacks)

        self.run_task([photo])

        stacks.filter.assert_called_once_with(stack_type__in=["raw_jpeg", "live_photo"])

    def test_stack_lookup_failure_is_swallowed(self):
        photo = FakePhoto(
            main_file=FakeFile(self.write_source("a.jpg")),
            stacks=FakeStacks(raises=OperationalError("no such table")),
        )

        result, job = self.run_task([photo])

        warning = self.mock_logger.warning.call_args
        self.assertIn("variant stacks", warning.args[0])
        self.assertEqual(warning.args[1], "fakehash")
        self.assertTrue(warning.kwargs["exc_info"])
        self.assertEqual(self.zip_names(result), ["a.jpg"])
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)

    def test_a_stack_lookup_bug_fails_the_job(self):
        # Only a database error is swallowed; a bug is not hidden behind a
        # warning and an archive that silently lacks the variants.
        photo = FakePhoto(
            main_file=FakeFile(self.write_source("a.jpg")),
            stacks=FakeStacks(raises=AttributeError("no stack_type")),
        )

        result, job = self.run_task([photo], filename="bug.zip")

        self.assertIsNone(result)
        self.assertTrue(job.failed)
        self.assertFalse(self.mock_logger.warning.called)
        self.assertFalse(
            os.path.exists(os.path.join(self.media_root, "zip", "bug.zip.part"))
        )


class ZipPhotosTaskErrorHandlingTest(ZipPhotosTaskTestBase):
    def test_unexpected_error_is_logged_and_fails_the_job(self):
        photo = FakePhoto(main_file=FakeFile(self.write_source("a.jpg")))
        job = self.make_job()

        with patch(
            "api.photos.zip_downloads.zipfile.ZipFile", side_effect=OSError("nope")
        ):
            result, job = self.run_task([photo], filename="broken.zip", job=job)

        # It used to complete the job, and the client then fetched an archive
        # that was not there.
        self.assertIsNone(result)
        self.assertFalse(
            os.path.exists(os.path.join(self.media_root, "zip", "broken.zip"))
        )
        self.assertTrue(self.mock_logger.exception.called)
        self.assertIn(
            "Error while converting files to zip",
            self.mock_logger.exception.call_args[0][0],
        )
        self.assertTrue(job.failed)
        self.assertIn("nope", job.result["error"])
        self.assertFalse(self.mock_schedule.called)

    def test_a_failure_half_way_removes_the_partial_archive(self):
        photos = [
            FakePhoto(main_file=FakeFile(self.write_source("a.jpg"))),
            FakePhoto(main_file=FakeFile(self.write_source("b.jpg"))),
        ]
        write = zipfile.ZipFile.write

        def disk_full_on_b(zf, path, *args, **kwargs):
            if path.endswith("b.jpg"):
                raise OSError("No space left on device")
            return write(zf, path, *args, **kwargs)

        with patch.object(zipfile.ZipFile, "write", disk_full_on_b):
            result, job = self.run_task(photos, filename="full.zip")

        self.assertIsNone(result)
        self.assertEqual(os.listdir(os.path.join(self.media_root, "zip")), [])
        self.assertTrue(job.failed)

    def test_a_job_cancelled_while_queued_does_no_work(self):
        job = self.make_job()
        job.cancel()
        with override_settings(MEDIA_ROOT=self.media_root):
            result = zip_photos_task(
                job_id=job.job_id, user=self.user, photos=[], filename="x.zip"
            )
        self.assertIsNone(result)
        self.assertFalse(os.path.exists(os.path.join(self.media_root, "zip")))
        self.assertFalse(self.mock_schedule.called)
        job.refresh_from_db()
        # It started when it was cancelled, not when its task ran.
        self.assertEqual(job.started_at, job.finished_at)
        self.assertTrue(job.cancelled)

    def test_photos_must_support_len(self):
        # ``count = len(photos)`` runs after lrj.start(), so a generator blows
        # up with the job already marked as started but never completed.
        job = self.make_job()
        with override_settings(MEDIA_ROOT=self.media_root):
            with self.assertRaises(TypeError):
                zip_photos_task(
                    job_id=job.job_id,
                    user=self.user,
                    photos=(p for p in []),
                    filename="x.zip",
                )
        job.refresh_from_db()
        self.assertIsNotNone(job.started_at)
        self.assertFalse(job.finished)
