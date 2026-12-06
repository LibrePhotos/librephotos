import os
import shutil
import subprocess
import tempfile
import unittest
import uuid
from collections.abc import Sequence
from unittest import mock

from django.test import SimpleTestCase, TestCase, override_settings

from api.directory_watcher.file_handlers import handle_file_group
from api.models import LongRunningJob, Photo
from api.photos.media_files import is_valid_media, is_video, looks_like_media
from api.runtime import binaries
from api.tests.utils import create_test_job, create_test_user
from api.thumbnails import render

NO_PACKETS = (
    "[vf#0:0] Cannot determine format of input 0:0 after EOF\n"
    "[out#0/webp] Nothing was written into output file, because at least one "
    "of its streams received no packets.\nConversion failed!"
)
FILTER_FAILED = (
    "[vf#0:0] Error reinitializing filters!\n"
    "[out#0/webp] Nothing was written into output file, because at least one "
    "of its streams received no packets.\nConversion failed!"
)


def _ffmpeg() -> str | None:
    return shutil.which("ffmpeg")


def _run(*args: str) -> None:
    ffmpeg = _ffmpeg()
    assert ffmpeg is not None
    subprocess.run(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", *args], check=True
    )


def _tone(path: str, *extra: str) -> str:
    _run("-f", "lavfi", "-i", "sine=duration=1", *extra, "-c:a", "aac", path)
    return path


def _song_with_cover(folder: str) -> str:
    cover = os.path.join(folder, "cover.jpg")
    _run("-f", "lavfi", "-i", "testsrc=size=64x64", "-frames:v", "1", cover)
    song = os.path.join(folder, "song.m4a")
    _run(
        "-f",
        "lavfi",
        "-i",
        "sine=duration=1",
        "-i",
        cover,
        "-map",
        "0",
        "-map",
        "1",
        "-c:a",
        "aac",
        "-c:v",
        "mjpeg",
        "-disposition:v:0",
        "attached_pic",
        "-f",
        "mp4",
        "-brand",
        "mp42",
        song,
    )
    return song


def _frameless_video(folder: str) -> str:
    whole = os.path.join(folder, "whole.mp4")
    _run(
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=160x120:rate=10:duration=1",
        "-c:v",
        "libx264",
        "-movflags",
        "+faststart",
        whole,
    )
    with open(whole, "rb") as handle:
        data = bytearray(handle.read())
    start = data.find(b"mdat") + 4
    data[start:] = bytes(len(data) - start)
    frameless = os.path.join(folder, "frameless.mp4")
    with open(frameless, "wb") as handle:
        handle.write(data)
    return frameless


def _media_root(case: unittest.TestCase) -> str:
    folder = tempfile.TemporaryDirectory()
    case.addCleanup(folder.cleanup)
    for directory in ("thumbnails_big", "square_thumbnails"):
        os.makedirs(os.path.join(folder.name, directory))
    settings = override_settings(MEDIA_ROOT=folder.name)
    settings.enable()
    case.addCleanup(settings.disable)
    return folder.name


class NoPacketsIsNoFrameTest(SimpleTestCase):
    def setUp(self) -> None:
        self.media = _media_root(self)
        no_filter = mock.patch.object(render.color, "video_filter", return_value=None)
        no_filter.start()
        self.addCleanup(no_filter.stop)

    def test_a_run_whose_stream_got_no_packets_is_retried_then_unreadable(
        self,
    ) -> None:
        def no_packets(
            name: str, args: Sequence[str], **kwargs: float
        ) -> subprocess.CompletedProcess[bytes]:
            raise binaries.ToolFailedError("ffmpeg", 3149573563, NO_PACKETS)

        run = mock.Mock(side_effect=no_packets)
        with (
            mock.patch.object(render.binaries, "run_tool", run),
            self.assertRaisesRegex(render.UnreadableVideoError, "no frame"),
        ):
            render.create_thumbnail_for_video("/v.mp4", "thumbnails_big", "h", ".webp")

        self.assertEqual(run.call_count, 2)
        self.assertEqual(run.call_args.args[1][:2], ["-ignore_editlist", "1"])

    def test_a_run_whose_filter_failed_is_a_reported_error(self) -> None:
        run = mock.Mock(
            side_effect=binaries.ToolFailedError("ffmpeg", 234, FILTER_FAILED)
        )
        with (
            mock.patch.object(render.binaries, "run_tool", run),
            self.assertRaises(render.VideoThumbnailError) as raised,
        ):
            render.create_thumbnail_for_video("/v.mp4", "thumbnails_big", "h", ".webp")

        self.assertNotIsInstance(raised.exception, render.UnreadableVideoError)
        self.assertEqual(run.call_count, 1)


@unittest.skipUnless(_ffmpeg(), "no ffmpeg")
class AudioAndFramelessVideoTest(SimpleTestCase):
    def setUp(self) -> None:
        self.media = _media_root(self)

    def test_an_mp4_with_only_sound_is_an_unreadable_video(self) -> None:
        sound = _tone(os.path.join(self.media, "sound.mp4"))

        with self.assertRaises(render.UnreadableVideoError):
            render.create_thumbnail_for_video(
                sound, "thumbnails_big", "h", ".webp", transfer=""
            )

    def test_a_video_without_a_decodable_frame_is_unreadable(self) -> None:
        frameless = _frameless_video(self.media)

        for make in (
            lambda: render.create_thumbnail_for_video(
                frameless, "thumbnails_big", "h", ".webp", transfer=""
            ),
            lambda: render.create_animated_thumbnail(
                frameless, 64, "square_thumbnails", "h", transfer=""
            ),
        ):
            with (
                self.subTest(make=make),
                self.assertRaises(render.UnreadableVideoError),
            ):
                make()

    def test_a_filter_that_fails_on_a_good_video_is_a_reported_error(self) -> None:
        clip = os.path.join(self.media, "clip.mp4")
        _run(
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=64x64:duration=1",
            "-c:v",
            "libx264",
            clip,
        )

        with (
            mock.patch.object(
                render.color, "video_filter", return_value="crop=2000:2000"
            ),
            self.assertRaises(render.VideoThumbnailError) as raised,
        ):
            render.create_thumbnail_for_video(clip, "thumbnails_big", "h", ".webp")

        self.assertNotIsInstance(raised.exception, render.UnreadableVideoError)

    def test_music_in_an_mp4_container_is_not_a_video(self) -> None:
        song = _song_with_cover(self.media)
        tone = _tone(os.path.join(self.media, "tone.m4a"), "-brand", "mp42")

        for path in (song, tone):
            with self.subTest(path=os.path.basename(path)):
                self.assertFalse(is_video(path))
                self.assertFalse(looks_like_media(path))


@unittest.skipUnless(_ffmpeg(), "no ffmpeg")
class MusicInTheLibraryTest(TestCase):
    def test_the_scan_ignores_a_song_without_a_warning(self) -> None:
        media = _media_root(self)
        user = create_test_user()
        job_id = str(uuid.uuid4())
        job = create_test_job(
            started_by=user,
            job_id=job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_target=1,
        )
        song = _song_with_cover(media)

        with self.assertNoLogs("api", "WARNING"):
            handle_file_group(user, [song], job_id)

        job.refresh_from_db()
        self.assertEqual(job.progress_current, 1)
        self.assertFalse((job.result or {}).get("error_count"))
        self.assertFalse(Photo.objects.filter(owner=user).exists())

    def test_an_uploaded_song_is_refused(self) -> None:
        media = _media_root(self)
        staged = os.path.join(media, "0b1c.part")
        shutil.copyfile(_song_with_cover(media), staged)

        self.assertFalse(is_valid_media(staged, create_test_user(), name="song.m4a"))
