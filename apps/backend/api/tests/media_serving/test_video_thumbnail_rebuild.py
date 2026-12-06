import os
import subprocess
import tempfile
from unittest import mock

from django.test import TestCase, override_settings

from api.directory_watcher import file_handlers, processing_jobs
from api.models import LongRunningJob, Photo, Thumbnail
from api.models.thumbnail import STAGED_THUMBNAIL_DIR, thumbnail_file_paths
from api.runtime import binaries
from api.tests.utils import create_test_photo, create_test_user
from api.thumbnails import render
from api.video import color, transcode_cache

HDR_PROBE = {
    "video_codec": "hevc",
    "video_pixel_format": "yuv420p10le",
    "video_color_transfer": "smpte2084",
    "video_container": "mov,mp4,m4a,3gp,3g2,mj2",
}


def _ffmpeg_failing_on(fail_on):
    """An ffmpeg writing every output, and failing half-way on the ones named.

    A failed run leaves a partial file behind, as a real one can, for
    ``_run_ffmpeg`` to clean up.
    """

    def run(tool, args, **kwargs):
        output = args[-1]
        with open(output, "wb") as handle:
            handle.write(b"new")
        if any(name in output for name in fail_on):
            raise binaries.ToolFailedError(tool, 1, "Invalid data")
        return subprocess.CompletedProcess(args, 0, b"", b"")

    return mock.patch.object(render.binaries, "run_tool", side_effect=run)


class _Killed(BaseException):
    """A worker killed mid-rebuild: no ``except Exception`` gets to run."""


class ThumbnailRebuildTest(TestCase):
    def setUp(self):
        self.media = tempfile.TemporaryDirectory()
        self.addCleanup(self.media.cleanup)
        settings = override_settings(MEDIA_ROOT=self.media.name)
        settings.enable()
        self.addCleanup(settings.disable)
        for patcher in (
            mock.patch.object(color, "h264_video_args", return_value=[]),
            mock.patch.object(color, "video_filter", return_value=None),
            # The files are not real pictures; what is read from them is not
            # what is being tested.
            mock.patch("api.thumbnails.render.calculate_aspect_ratio"),
            mock.patch("api.thumbnails.render.refresh_perceptual_hash"),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user, video=True)
        Photo.objects.filter(pk=self.photo.pk).update(video_color_transfer=None)
        self.paths = thumbnail_file_paths(self.photo.image_hash)
        self.video_paths = [
            path
            for path in self.paths
            if path.endswith(".mp4") or os.sep + "thumbnails_big" + os.sep in path
        ]
        for path in self.video_paths:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as handle:
                handle.write(b"old")

    def _contents(self):
        found = {}
        for path in self.video_paths:
            if os.path.exists(path):
                with open(path, "rb") as handle:
                    found[os.path.basename(os.path.dirname(path))] = handle.read()
        return found

    def _leftovers(self):
        return os.listdir(os.path.join(self.media.name, STAGED_THUMBNAIL_DIR))

    def _thumbnail(self):
        return Thumbnail.objects.get(photo=self.photo)

    def test_a_failed_rebuild_leaves_the_old_thumbnails(self):
        with (
            _ffmpeg_failing_on([".webp"]),
            self.assertRaises(render.VideoThumbnailError),
        ):
            render.regenerate_thumbnails(self._thumbnail(), new_colors=True)
        self.assertEqual(
            self._contents(),
            {
                "thumbnails_big": b"old",
                "square_thumbnails": b"old",
                "square_thumbnails_small": b"old",
            },
        )
        self.assertEqual(self._leftovers(), [])

    def test_a_rebuild_that_fails_half_way_does_not_mix_old_and_new(self):
        """The poster frame was made before the animated thumbnail failed."""
        with (
            _ffmpeg_failing_on([".mp4"]),
            self.assertRaises(render.VideoThumbnailError),
        ):
            render.regenerate_thumbnails(self._thumbnail(), new_colors=True)
        self.assertEqual(set(self._contents().values()), {b"old"})
        self.assertEqual(len(self._contents()), 3)

    def test_a_rebuild_that_works_replaces_them_and_leaves_nothing_behind(self):
        """The small square older releases made is not made again: it goes
        with the old thumbnails."""
        with _ffmpeg_failing_on([]):
            render.regenerate_thumbnails(self._thumbnail(), new_colors=True)
        self.assertEqual(
            self._contents(), {"thumbnails_big": b"new", "square_thumbnails": b"new"}
        )
        self.assertEqual(self._leftovers(), [])

    def test_probe_videos_keeps_the_thumbnail_when_ffmpeg_fails(self):
        job_id = "00000000-0000-0000-0000-000000002157"
        with (
            mock.patch.object(color, "probe", return_value=HDR_PROBE),
            mock.patch.object(transcode_cache, "discard"),
            _ffmpeg_failing_on([".mp4"]),
        ):
            processing_jobs.probe_videos(self.user, job_id)
        self.assertEqual(set(self._contents().values()), {b"old"})
        self.assertEqual(len(self._contents()), 3)
        self.assertEqual(self._leftovers(), [])
        job = LongRunningJob.objects.get(job_id=job_id)
        self.assertTrue(job.finished)
        self.assertEqual(job.result["error_count"], 1)
        self.photo.refresh_from_db()
        self.assertEqual(self.photo.video_color_transfer, "smpte2084")

    def test_probe_videos_killed_mid_rebuild_tries_the_video_again(self):
        with (
            mock.patch.object(color, "probe", return_value=HDR_PROBE),
            mock.patch.object(transcode_cache, "discard"),
            mock.patch.object(render.binaries, "run_tool", side_effect=_Killed),
            self.assertRaises(_Killed),
        ):
            processing_jobs.probe_videos(
                self.user, "00000000-0000-0000-0000-000000002158"
            )
        self.photo.refresh_from_db()
        self.assertIsNone(self.photo.video_color_transfer)
        self.assertEqual(list(processing_jobs.videos_to_probe(self.user)), [self.photo])

        with (
            mock.patch.object(color, "probe", return_value=HDR_PROBE),
            mock.patch.object(transcode_cache, "discard"),
            mock.patch.object(color, "video_filter", return_value=None) as poster,
            _ffmpeg_failing_on([]),
        ):
            processing_jobs.probe_videos(
                self.user, "00000000-0000-0000-0000-000000002159"
            )
        self.assertEqual(set(self._contents().values()), {b"new"})
        self.assertEqual(self._leftovers(), [])
        # The rebuild read the probe before it was saved.
        self.assertEqual(poster.call_args.kwargs["transfer"], "smpte2084")
        self.photo.refresh_from_db()
        self.assertEqual(self.photo.video_color_transfer, "smpte2084")

    def _rescan(self):
        """A full rescan's processing of the video, the steps after it stubbed."""
        photo = Photo.objects.get(pk=self.photo.pk)
        with (
            mock.patch("api.metadata.photo_reader.extract_exif_data"),
            mock.patch.object(file_handlers, "extract_date_time"),
            mock.patch("api.classification.screenshots.classify", return_value=False),
            mock.patch.object(
                file_handlers, "calculate_hash_from_thumbnail", return_value=None
            ),
            mock.patch("api.thumbnails.render.calculate_dominant_color"),
            mock.patch.object(file_handlers.PhotoSearch, "recreate_search_captions"),
        ):
            file_handlers._process_photo(
                photo, photo.main_file.path, None, file_handlers.datetime.datetime.now()
            )

    def test_a_rescan_rebuilds_from_the_probe_it_has_not_saved_yet(self):
        with (
            mock.patch.object(color, "probe", return_value=HDR_PROBE),
            mock.patch.object(transcode_cache, "discard"),
            mock.patch.object(color, "video_filter", return_value=None) as poster,
            _ffmpeg_failing_on([]),
        ):
            self._rescan()
        self.assertEqual(set(self._contents().values()), {b"new"})
        self.assertEqual(self._leftovers(), [])
        self.assertEqual(poster.call_args.kwargs["transfer"], "smpte2084")
        self.photo.refresh_from_db()
        self.assertEqual(self.photo.video_color_transfer, "smpte2084")

    def test_a_rescan_killed_mid_rebuild_leaves_the_video_to_probe_videos(self):
        """With the probe saved first, nothing would repair it or put them back."""
        with (
            mock.patch.object(color, "probe", return_value=HDR_PROBE),
            mock.patch.object(transcode_cache, "discard"),
            mock.patch.object(render.binaries, "run_tool", side_effect=_Killed),
            self.assertRaises(_Killed),
        ):
            self._rescan()
        self.photo.refresh_from_db()
        self.assertIsNone(self.photo.video_color_transfer)
        self.assertEqual(list(processing_jobs.videos_to_probe(self.user)), [self.photo])

        with (
            mock.patch.object(color, "probe", return_value=HDR_PROBE),
            mock.patch.object(transcode_cache, "discard"),
            _ffmpeg_failing_on([]),
        ):
            processing_jobs.probe_videos(
                self.user, "00000000-0000-0000-0000-000000002160"
            )
        self.assertEqual(set(self._contents().values()), {b"new"})
        self.assertEqual(self._leftovers(), [])
        self.photo.refresh_from_db()
        self.assertEqual(self.photo.video_color_transfer, "smpte2084")
