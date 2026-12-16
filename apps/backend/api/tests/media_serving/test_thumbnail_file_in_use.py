import logging
import os
import sys
import threading
import unittest
from types import SimpleNamespace
from unittest import mock

from django.db import connection
from django.test import SimpleTestCase, TestCase

from api.jobs import upload_import
from api.runtime import binaries
from api.tests.photos.rotate_race_support import (
    fake_rendering,
    fresh,
    on_disk,
    staged_files,
)
from api.tests.utils import create_test_photo, create_test_user
from api.thumbnails import render

REAL_REPLACE = os.replace


def refused(winerror: int) -> PermissionError:
    error = PermissionError(13, "Access is denied")
    error.winerror = winerror
    return error


class HeldThumbnailPublishTest(TestCase):
    def setUp(self):
        fake_rendering(self)
        self.photo = fresh(create_test_photo(owner=create_test_user()))
        self.thumbnail = self.photo.thumbnail
        self.assertTrue(render.publish_thumbnails(self.thumbnail, self.stage(3)))
        self.before = on_disk(fresh(self.photo))
        self.big = render._media_path("thumbnails_big", self.photo.image_hash, ".webp")
        self.depths: list[int] = []
        self.moves: list[tuple[str, str]] = []
        self.sleeping = mock.patch.object(render.time, "sleep", self.sleep)
        self.sleeping.start()
        self.addCleanup(self.sleeping.stop)

    def stage(self, orientation: int) -> render.StagedThumbnails:
        revision = render.request_thumbnails(self.photo, self.thumbnail.pk)
        return render.stage_thumbnails(
            self.thumbnail, render.RenderTicket(orientation, revision)
        )

    def sleep(self, seconds: float) -> None:
        self.depths.append(len(connection.atomic_blocks))

    def replacing(self, held_for: int):
        calls = {"held": 0}

        def replace(source: str, target: str) -> None:
            if target == self.big and calls["held"] < held_for:
                calls["held"] += 1
                raise refused(32 if source == target else 5)
            if source != target:
                self.moves.append((source, target))
            REAL_REPLACE(source, target)

        return mock.patch.object(render.os, "replace", replace)

    def test_a_thumbnail_held_for_a_moment_is_published_once_it_is_let_go(self):
        staged = self.stage(1)
        outside = len(connection.atomic_blocks)

        with self.replacing(held_for=2):
            self.assertTrue(render.publish_thumbnails(self.thumbnail, staged))

        self.assertEqual("orientation 1", on_disk(fresh(self.photo))["thumbnails_big"])
        self.assertEqual([outside, outside], self.depths)

    def test_a_thumbnail_held_too_long_keeps_the_old_one_without_waiting_locked(self):
        staged = self.stage(1)
        outside = len(connection.atomic_blocks)

        with (
            self.replacing(held_for=99),
            self.assertRaises(render.ThumbnailFileBusyError),
        ):
            render.publish_thumbnails(self.thumbnail, staged)

        self.assertEqual(self.before, on_disk(fresh(self.photo)))
        self.assertEqual([], staged_files(self.photo))
        self.assertEqual([], self.moves)
        self.assertEqual([outside] * len(render.HELD_RETRY_SECONDS), self.depths)

    def test_a_thumbnail_windows_refuses_to_replace_is_not_waited_for(self):
        staged = self.stage(1)

        def replace(source: str, target: str) -> None:
            if source != target and target == self.big:
                raise refused(5)
            REAL_REPLACE(source, target)

        with (
            mock.patch.object(render.os, "replace", replace),
            self.assertRaises(PermissionError) as raised,
        ):
            render.publish_thumbnails(self.thumbnail, staged)

        self.assertNotIsInstance(raised.exception, render.ThumbnailFileBusyError)
        self.assertEqual([], self.depths)
        self.assertEqual(self.before, on_disk(fresh(self.photo)))
        self.assertEqual([], staged_files(self.photo))

    def test_a_held_thumbnail_is_only_a_warning(self):
        with self.assertLogs("test", logging.WARNING) as logs:
            render.log_media_failure(
                logging.getLogger("test"),
                render.ThumbnailFileBusyError(13, "busy", self.big),
                "could not generate thumbnail for image %s",
                "x",
            )

        self.assertEqual(["WARNING"], [record.levelname for record in logs.records])
        self.assertIsNone(logs.records[0].exc_info)

    @unittest.skipUnless(sys.platform == "win32", "Windows file sharing")
    def test_a_thumbnail_open_on_windows_is_published_after_it_is_closed(self):
        self.sleeping.stop()
        staged = self.stage(1)
        reader = open(self.big, "rb")
        self.addCleanup(reader.close)
        threading.Timer(0.1, reader.close).start()

        self.assertTrue(render.publish_thumbnails(self.thumbnail, staged))

        self.assertEqual("orientation 1", on_disk(fresh(self.photo))["thumbnails_big"])


class BlockedFfmpegTest(SimpleTestCase):
    def setUp(self) -> None:
        render._blocked_tools_told.clear()
        self.addCleanup(render._blocked_tools_told.clear)

    def blocked(self, winerror: int) -> render.VideoThumbnailError:
        cause = OSError(22, "An Application Control policy has blocked this file")
        cause.winerror = winerror
        try:
            raise binaries.ToolMissingError("ffmpeg", str(cause)) from cause
        except binaries.ToolMissingError as error:
            return render._video_error(error)

    def test_ffmpeg_blocked_by_windows_is_told_once_without_an_error_report(self):
        error = self.blocked(4551)
        self.assertIsInstance(error, render.VideoToolBlockedError)

        with self.assertLogs("test", logging.INFO) as logs:
            for _ in range(3):
                render.log_media_failure(
                    logging.getLogger("test"), error, "no thumbnail %s", "x"
                )

        levels = [record.levelname for record in logs.records]
        self.assertEqual(["WARNING", "INFO", "INFO"], levels)
        self.assertIn("Smart App Control", logs.records[0].getMessage())

    def test_a_missing_ffmpeg_is_still_an_error(self):
        error = self.blocked(2)

        self.assertNotIsInstance(error, render.VideoToolBlockedError)
        with self.assertLogs("test", logging.ERROR):
            try:
                raise error
            except render.VideoThumbnailError as raised:
                render.log_media_failure(
                    logging.getLogger("test"), raised, "no thumbnail %s", "x"
                )


class UploadStepWarningTest(SimpleTestCase):
    def run_media_step(self, error: Exception) -> upload_import.UploadOutcome:
        def media(upload: object) -> None:
            raise error

        upload = SimpleNamespace(
            photo=SimpleNamespace(pk="p"), path="a.mp4", job_id="j"
        )
        with mock.patch.object(upload_import, "UPLOAD_STEPS", (("media", media),)):
            with self.assertLogs("api.jobs.upload_import", logging.WARNING) as logs:
                outcome = upload_import.run_upload_steps(upload)
        self.assertEqual(["WARNING"], [record.levelname for record in logs.records])
        return outcome

    def test_an_upload_whose_thumbnail_is_held_is_only_a_warning(self):
        outcome = self.run_media_step(render.ThumbnailFileBusyError(13, "busy", "x"))

        self.assertEqual("media", outcome.failed_stage)

    def test_an_upload_video_with_a_blocked_ffmpeg_is_only_a_warning(self):
        outcome = self.run_media_step(render.VideoToolBlockedError("blocked"))

        self.assertEqual("media", outcome.failed_stage)
