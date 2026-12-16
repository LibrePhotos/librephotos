import logging
import os
import sys
import tempfile
import threading
import unittest
from unittest import mock

from django.test import SimpleTestCase

from api.runtime import binaries
from api.thumbnails import render

REAL_REPLACE = os.replace


def in_use(winerror: int = 5) -> PermissionError:
    error = PermissionError(13, "Access is denied")
    error.winerror = winerror
    return error


class Flaky:
    def __init__(self, failures: list[OSError]) -> None:
        self.failures = failures
        self.calls = 0

    def __call__(self, source: str, target: str) -> None:
        self.calls += 1
        if self.failures:
            raise self.failures.pop(0)
        REAL_REPLACE(source, target)


class ThumbnailFileInUseTest(SimpleTestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.final = os.path.join(folder.name, "thumbnails_big", "h.webp")
        os.makedirs(os.path.dirname(self.final))
        with open(self.final, "wb") as handle:
            handle.write(b"old")
        self.staged_path = os.path.join(folder.name, "h.webp.staged")
        with open(self.staged_path, "wb") as handle:
            handle.write(b"new")
        self.staged = render.StagedThumbnails(
            revision=1,
            local_orientation=1,
            files=((self.staged_path, self.final),),
            source="",
            square=None,
            whole=True,
        )
        self.sleeping = mock.patch.object(render.time, "sleep")
        self.sleep = self.sleeping.start()
        self.addCleanup(self.sleeping.stop)

    def published(self) -> bytes:
        with open(self.final, "rb") as handle:
            return handle.read()

    def test_a_thumbnail_another_program_reads_is_replaced_once_it_lets_go(self):
        replace = Flaky([in_use(5), in_use(32)])

        with mock.patch.object(render.os, "replace", replace):
            render._replace_all(self.staged)

        self.assertEqual(b"new", self.published())
        self.assertEqual(3, replace.calls)
        self.assertFalse(os.path.exists(self.staged_path))

    def test_a_thumbnail_held_open_too_long_keeps_the_old_one_and_only_warns(self):
        replace = Flaky([in_use()] * (len(render.REPLACE_RETRY_SECONDS) + 1))

        with (
            mock.patch.object(render.os, "replace", replace),
            self.assertRaises(render.ThumbnailFileBusyError),
        ):
            render._replace_all(self.staged)

        self.assertEqual(b"old", self.published())
        self.assertFalse(os.path.exists(self.staged_path))
        with self.assertLogs("test", logging.WARNING) as logs:
            render.log_media_failure(
                logging.getLogger("test"),
                render.ThumbnailFileBusyError(13, "busy", self.final),
                "could not generate thumbnail for image %s",
                "x",
            )
        self.assertEqual(["WARNING"], [record.levelname for record in logs.records])
        self.assertIsNone(logs.records[0].exc_info)

    def test_a_permission_the_folder_denies_is_not_waited_for(self):
        replace = Flaky([PermissionError(13, "Permission denied")])

        with (
            mock.patch.object(render.os, "replace", replace),
            self.assertRaises(PermissionError) as raised,
        ):
            render._replace_all(self.staged)

        self.assertNotIsInstance(raised.exception, render.ThumbnailFileBusyError)
        self.assertEqual(1, replace.calls)
        self.sleep.assert_not_called()

    @unittest.skipUnless(sys.platform == "win32", "Windows file sharing")
    def test_a_thumbnail_open_on_windows_is_replaced_after_it_is_closed(self):
        self.sleeping.stop()
        reader = open(self.final, "rb")
        self.addCleanup(reader.close)
        threading.Timer(0.1, reader.close).start()

        render._replace_all(self.staged)

        self.assertEqual(b"new", self.published())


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
