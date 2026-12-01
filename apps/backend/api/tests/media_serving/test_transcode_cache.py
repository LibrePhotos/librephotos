"""The disk cache that makes a converted video seekable.

"Always transcode videos" pipes a file the browser cannot decode through
ffmpeg and streams the result as it is produced. That stream has no known
length, so it carries no Content-Length and no Accept-Ranges, and a Range
request against it can only be answered from the beginning -- which is to say
that for anyone with the setting on, no video could be sought at all.

The conversion is therefore also written to a file once, in the background, and
later plays are served from that. These tests cover the two things that makes
that safe: nothing is ever served before it is complete, and the cache stays
inside both of the ceilings it is given.
"""

import os
import shlex
import sys
import tempfile
import threading
from unittest import mock

from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from api.photos.files import remove_photo
from api.tests.utils import create_test_file, create_test_photo, create_test_user
from api.video import transcode_cache
from api.views import media

GB = transcode_cache.BYTES_PER_GB


def _write(path, content=b"x"):
    with open(path, "wb") as handle:
        handle.write(content)
    return path


class CacheDirectoryTestCase(TestCase):
    """A cache in a temporary directory, roomy unless a test says otherwise."""

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = os.path.join(self.directory.name, "transcoded")
        os.makedirs(self.root)
        settings = override_settings(
            TRANSCODE_CACHE_ROOT=self.root,
            TRANSCODE_CACHE_MAX_GB=1,
            TRANSCODE_CACHE_MIN_FREE_GB=0,
            TRANSCODE_CACHE_MAX_CONCURRENT=1,
        )
        settings.enable()
        self.addCleanup(settings.disable)


class EnablementTest(CacheDirectoryTestCase):
    def test_a_size_of_zero_switches_caching_off(self):
        with override_settings(TRANSCODE_CACHE_MAX_GB=0):
            self.assertFalse(transcode_cache.is_enabled())

    def test_it_is_on_when_it_has_somewhere_to_write_and_room_to_write(self):
        self.assertTrue(transcode_cache.is_enabled())


class LookupTest(CacheDirectoryTestCase):
    def setUp(self):
        super().setUp()
        self.photo = create_test_photo(owner=create_test_user(), video=True)

    def test_nothing_cached_yet(self):
        self.assertIsNone(transcode_cache.cached_path(self.photo))

    def test_a_finished_file_is_found(self):
        path = _write(transcode_cache.final_path(self.photo.image_hash))
        self.assertEqual(transcode_cache.cached_path(self.photo), path)

    def test_a_conversion_still_running_is_not_served(self):
        # The part-file is the work in progress. Serving it would hand out a
        # video that plays half way and stops.
        _write(transcode_cache.final_path(self.photo.image_hash) + ".part")
        self.assertIsNone(transcode_cache.cached_path(self.photo))

    def test_serving_marks_the_file_as_recently_used(self):
        # mtime is the only ordering the eviction has: access times cannot be
        # relied on, since plenty of volumes are mounted noatime or relatime.
        path = _write(transcode_cache.final_path(self.photo.image_hash))
        os.utime(path, (1000, 1000))
        transcode_cache.cached_path(self.photo)
        self.assertGreater(os.stat(path).st_mtime, 1000)

    def test_a_disabled_cache_never_reports_a_hit(self):
        _write(transcode_cache.final_path(self.photo.image_hash))
        with override_settings(TRANSCODE_CACHE_MAX_GB=0):
            self.assertIsNone(transcode_cache.cached_path(self.photo))


class EstimateTest(CacheDirectoryTestCase):
    def test_the_estimate_follows_the_recorded_duration(self):
        owner = create_test_user()
        short = create_test_photo(owner=owner, video=True, video_length="60")
        long = create_test_photo(owner=owner, video=True, video_length="600")
        self.assertAlmostEqual(
            transcode_cache.estimated_size(long),
            transcode_cache.estimated_size(short) * 10,
            delta=10,
        )

    def test_a_video_of_unknown_length_is_still_worth_starting(self):
        photo = create_test_photo(owner=create_test_user(), video=True)
        photo.video_length = None
        self.assertGreater(transcode_cache.estimated_size(photo), 0)


class CommandTest(CacheDirectoryTestCase):
    def test_the_height_is_a_ceiling_rather_than_a_target(self):
        # "scale=-2:720" enlarges anything shorter, which is most phone footage
        # and exactly the material that needs converting.
        command = transcode_cache.build_command("/in.mkv", "/out.part")
        self.assertIn("scale=-2:'trunc(min(720,ih)/2)*2'", command)

    def test_the_cached_copy_is_encoded_more_carefully_than_the_live_one(self):
        # Nothing is waiting on this conversion, and ultrafast costs roughly
        # double the bytes for the same picture.
        command = transcode_cache.build_command("/in.mkv", "/out.part")
        self.assertIn("veryfast", command)
        self.assertNotIn("ultrafast", command)

    def test_the_result_is_laid_out_for_playing_over_http(self):
        command = transcode_cache.build_command("/in.mkv", "/out.part")
        self.assertIn("+faststart", command)

    def test_it_stands_back_from_whatever_else_the_server_is_doing(self):
        # Nobody is waiting for this conversion, so it must not take the machine
        # away from playback, thumbnails or a scan.
        command = transcode_cache.build_command("/in.mkv", "/out.part")
        self.assertIn("nice", command[0])
        self.assertEqual(command[1:3], ["-n", "10"])

    def test_the_encoder_is_capped_at_half_the_cores(self):
        # ffmpeg takes every core by default. The flag has to sit after the
        # input, or it limits decoding rather than encoding.
        command = transcode_cache.build_command("/in.mkv", "/out.part")
        threads = command.index("-threads")
        self.assertGreater(threads, command.index("/in.mkv"))
        self.assertEqual(command[threads + 1], str(max(1, (os.cpu_count() or 2) // 2)))


class MakeRoomTest(CacheDirectoryTestCase):
    def test_the_least_recently_served_go_first(self):
        old = _write(os.path.join(self.root, "old.mp4"), b"a" * 1000)
        recent = _write(os.path.join(self.root, "recent.mp4"), b"b" * 1000)
        os.utime(old, (1000, 1000))
        os.utime(recent, (2000, 2000))

        # Two 1000-byte entries in a 2500-byte cache: making room for another
        # 1000 costs exactly one of them, and it should be the older.
        with override_settings(TRANSCODE_CACHE_MAX_GB=2500 / GB):
            self.assertTrue(transcode_cache.make_room(self.root, 1000))

        self.assertFalse(os.path.exists(old))
        self.assertTrue(os.path.exists(recent))

    def test_a_conversion_in_progress_is_never_evicted(self):
        part = _write(os.path.join(self.root, "busy.mp4.part"), b"a" * 1000)
        with override_settings(TRANSCODE_CACHE_MAX_GB=500 / GB):
            transcode_cache.make_room(self.root, 400)
        self.assertTrue(os.path.exists(part))

    def test_it_gives_up_rather_than_emptying_the_cache_for_nothing(self):
        _write(os.path.join(self.root, "kept.mp4"), b"a" * 100)
        with override_settings(TRANSCODE_CACHE_MAX_GB=1000 / GB):
            self.assertFalse(transcode_cache.make_room(self.root, 5000))

    def test_the_free_space_floor_is_respected_even_with_room_in_the_budget(self):
        # The volume holds the thumbnails and, in the default layout, the
        # database. Filling it is a worse outcome than converting again.
        with override_settings(TRANSCODE_CACHE_MIN_FREE_GB=1):
            with mock.patch.object(
                transcode_cache, "free_bytes", return_value=GB + 1000
            ):
                self.assertFalse(transcode_cache.make_room(self.root, 5000))
                self.assertTrue(transcode_cache.make_room(self.root, 500))


class StalePartTest(CacheDirectoryTestCase):
    def test_an_abandoned_conversion_stops_blocking_its_video(self):
        # The part-file is how the claim is held across worker processes, so a
        # worker killed mid-conversion would otherwise make that one video
        # uncacheable forever.
        stale = _write(os.path.join(self.root, "stale.mp4.part"))
        fresh = _write(os.path.join(self.root, "fresh.mp4.part"))
        os.utime(stale, (1000, 1000))

        transcode_cache._drop_stale_parts(self.root)

        self.assertFalse(os.path.exists(stale))
        self.assertTrue(os.path.exists(fresh))


class RunTranscodeTest(CacheDirectoryTestCase):
    def setUp(self):
        super().setUp()
        self.final = os.path.join(self.root, "clip.mp4")
        self.part = transcode_cache._claim_output(self.final)

    def _command(self, script):
        return ["sh", "-c", script.format(part=shlex.quote(self.part))]

    def test_a_finished_conversion_is_published_under_its_real_name(self):
        self.assertTrue(
            transcode_cache.run_transcode(
                self._command("printf video > {part}"), self.part, self.final
            )
        )
        self.assertFalse(os.path.exists(self.part))
        with open(self.final, "rb") as handle:
            self.assertEqual(handle.read(), b"video")

    def test_a_failed_conversion_leaves_nothing_behind(self):
        # Publishing on failure is the one thing that must never happen: a
        # truncated file would play part way through and stop, for good.
        self.assertFalse(
            transcode_cache.run_transcode(
                self._command("printf half > {part}; exit 3"), self.part, self.final
            )
        )
        self.assertFalse(os.path.exists(self.final))
        self.assertFalse(os.path.exists(self.part))

    def test_an_empty_result_is_not_published(self):
        self.assertFalse(
            transcode_cache.run_transcode(self._command("true"), self.part, self.final)
        )
        self.assertFalse(os.path.exists(self.final))

    def _run_in_thread(self, command, seconds=30):
        """run_transcode's answer, or None if it is still running after ``seconds``."""
        answers = []
        thread = threading.Thread(
            target=lambda: answers.append(
                transcode_cache.run_transcode(command, self.part, self.final)
            ),
            daemon=True,
        )
        thread.start()
        thread.join(timeout=seconds)
        return answers[0] if answers else None

    def test_a_conversion_that_complains_a_lot_still_finishes(self):
        """Its stderr was a pipe nobody read.

        A file that decodes badly makes ffmpeg write an error line per frame,
        even at -loglevel error. Past the pipe's capacity (64 KB on Linux, less
        on Windows) ffmpeg blocked in write() for good, holding a transcode
        slot and its part-file until the server restarted.
        """
        code = (
            "import sys; sys.stderr.write('corrupt frame\\n' * 100000); "
            f"open({self.part!r}, 'w').write('video')"
        )
        self.assertIs(self._run_in_thread([sys.executable, "-c", code]), True)
        with open(self.final, "rb") as handle:
            self.assertEqual(handle.read(), b"video")

    def _quick_watch(self):
        for name, value in (("SPACE_CHECK_SECONDS", 0.1), ("STALL_SECONDS", 1)):
            patch = mock.patch.object(transcode_cache, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def test_a_conversion_that_stops_making_progress_is_killed(self):
        """A stuck ffmpeg used to hold its slot and part-file until a restart."""
        self._quick_watch()
        code = f"open({self.part!r}, 'w').write('half'); import time; time.sleep(60)"
        with self.assertLogs("api.video.transcode_cache", "WARNING") as logs:
            self.assertIs(self._run_in_thread([sys.executable, "-c", code]), False)
        self.assertIn("no progress", logs.output[0])
        self.assertFalse(os.path.exists(self.part))
        self.assertFalse(os.path.exists(self.final))

    def test_a_slow_conversion_that_keeps_writing_is_left_alone(self):
        self._quick_watch()
        code = (
            "import time\n"
            f"with open({self.part!r}, 'w') as out:\n"
            "    for _ in range(25):\n"
            "        out.write('frame'); out.flush(); time.sleep(0.1)\n"
        )
        self.assertIs(self._run_in_thread([sys.executable, "-c", code]), True)
        self.assertTrue(os.path.exists(self.final))

    def test_a_failed_conversion_says_why(self):
        code = (
            "import sys; sys.stderr.write('x' * 100000 + 'moov atom not found'); "
            "sys.exit(1)"
        )
        with self.assertLogs("api.video.transcode_cache", "WARNING") as logs:
            self.assertIs(self._run_in_thread([sys.executable, "-c", code]), False)
        self.assertIn("moov atom not found", logs.output[0])
        self.assertFalse(os.path.exists(self.final))

    def test_a_command_that_cannot_even_start_is_survived(self):
        _write(self.part)
        self.assertFalse(
            transcode_cache.run_transcode(
                ["/nonexistent/ffmpeg"], self.part, self.final
            )
        )
        self.assertFalse(os.path.exists(self.part))


class EnsureCachedTest(CacheDirectoryTestCase):
    def setUp(self):
        super().setUp()
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user, video=True, video_length="10")
        source = _write(os.path.join(self.directory.name, "source.mkv"), b"source")
        self.photo.main_file = create_test_file(source, self.user, b"source")
        self.photo.save()
        self.started = []

    def _start(self, command, part, final, root):
        self.started.append((command, part, final))

    def test_it_claims_the_work_and_starts_a_conversion(self):
        self.assertTrue(transcode_cache.ensure_cached(self.photo, start=self._start))
        self.assertEqual(len(self.started), 1)
        self.assertTrue(os.path.exists(self.started[0][1]))

    def test_a_second_request_does_not_start_a_second_conversion(self):
        # The part-file is created with O_EXCL, which is the only claim that
        # holds across the several worker processes the backend runs.
        transcode_cache.ensure_cached(self.photo, start=self._start)
        self.assertFalse(transcode_cache.ensure_cached(self.photo, start=self._start))
        self.assertEqual(len(self.started), 1)

    def test_an_already_cached_video_is_left_alone(self):
        _write(transcode_cache.final_path(self.photo.image_hash))
        self.assertFalse(transcode_cache.ensure_cached(self.photo, start=self._start))

    def test_only_so_many_conversions_run_at_once(self):
        _write(os.path.join(self.root, "someone-else.mp4.part"))
        self.assertFalse(transcode_cache.ensure_cached(self.photo, start=self._start))

    def test_a_full_disk_declines_the_work_instead_of_failing(self):
        with override_settings(TRANSCODE_CACHE_MIN_FREE_GB=1):
            with mock.patch.object(transcode_cache, "free_bytes", return_value=1000):
                self.assertFalse(
                    transcode_cache.ensure_cached(self.photo, start=self._start)
                )
        self.assertEqual(
            [transcode_cache.LOCK_NAME],
            os.listdir(self.root),
        )

    def test_caching_switched_off_does_nothing_at_all(self):
        with override_settings(TRANSCODE_CACHE_MAX_GB=0):
            self.assertFalse(
                transcode_cache.ensure_cached(self.photo, start=self._start)
            )
        self.assertEqual(self.started, [])

    def test_a_photo_with_no_file_is_not_attempted(self):
        self.photo.main_file = None
        self.assertFalse(transcode_cache.ensure_cached(self.photo, start=self._start))


class DiscardTest(CacheDirectoryTestCase):
    def test_deleting_a_photo_takes_its_cached_copy_with_it(self):
        user = create_test_user()
        photo = create_test_photo(owner=user, video=True, in_trashcan=True)
        final = _write(transcode_cache.final_path(photo.image_hash))
        transcode_cache._claim_output(final)

        with self.captureOnCommitCallbacks(execute=True):
            remove_photo(photo)

        self.assertFalse(os.path.exists(final))
        self.assertFalse(os.path.exists(transcode_cache._claim_path(final)))


class TranscodingUserTestCase(CacheDirectoryTestCase):
    """A user with "Always transcode videos" on, a video and a signed-in client."""

    def setUp(self):
        super().setUp()
        self.user = create_test_user()
        self.user.transcode_videos = True
        self.user.save()
        self.photo = create_test_photo(owner=self.user, video=True)
        source = _write(os.path.join(self.directory.name, "source.mkv"), b"source")
        self.photo.main_file = create_test_file(source, self.user, b"source")
        self.photo.save()
        self.client = APIClient()
        self.client.cookies["jwt"] = str(RefreshToken.for_user(self.user).access_token)


def _live_conversion(chunks, copy_can_start=False):
    """Patches standing in for a live conversion that streams ``chunks``.

    ``copy_can_start`` is what the conversion says about starting the copy
    beside it: False while it is not far enough ahead of the viewer.
    """
    transcoder = mock.MagicMock()
    transcoder.copy_can_start.return_value = copy_can_start
    return (
        mock.patch.object(media, "VideoTranscoder", return_value=transcoder),
        mock.patch.object(media, "gen", return_value=iter(chunks)),
    )


@override_settings(SERVE_FRONTEND=True)
class ServingACachedTranscodeTest(TranscodingUserTestCase):
    """What the media endpoint does once a seekable copy exists."""

    def test_the_file_is_served_instead_of_a_conversion_being_started(self):
        _write(transcode_cache.final_path(self.photo.image_hash), b"cached mp4")

        with mock.patch.object(media, "VideoTranscoder") as transcoder:
            response = self.client.get(f"/media/photos/{self.photo.image_hash}")

        transcoder.assert_not_called()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Accept-Ranges"], "bytes")
        response.close()

    def test_the_cached_copy_can_be_sought(self):
        # The whole point: a live conversion has no length and no ranges, so
        # until there is a file there is no seeking.
        _write(transcode_cache.final_path(self.photo.image_hash), b"0123456789")

        with mock.patch.object(media, "VideoTranscoder"):
            response = self.client.get(
                f"/media/photos/{self.photo.image_hash}", HTTP_RANGE="bytes=4-6"
            )

        self.assertEqual(response.status_code, 206)
        self.assertEqual(response["Content-Range"], "bytes 4-6/10")
        self.assertEqual(b"".join(response.streaming_content), b"456")

    @override_settings(SERVE_FRONTEND=False)
    def test_behind_the_proxy_the_web_server_is_handed_the_file(self):
        # nginx answers ranges by itself, so the redirect is all that is needed
        # for seeking to work there.
        with override_settings(MEDIA_ROOT=self.directory.name):
            _write(transcode_cache.final_path(self.photo.image_hash), b"cached mp4")

            with mock.patch.object(media, "VideoTranscoder") as transcoder:
                response = self.client.get(f"/media/photos/{self.photo.image_hash}")

        transcoder.assert_not_called()
        self.assertEqual(
            response["X-Accel-Redirect"],
            f"/protected_media/transcoded/{self.photo.image_hash}.mp4",
        )
        self.assertEqual(response["Content-Type"], "video/mp4")

    def test_the_first_play_still_streams_live(self):
        video, gen = _live_conversion([b"live"])
        with video, gen, mock.patch.object(media.transcode_cache, "ensure_cached"):
            response = self.client.get(f"/media/photos/{self.photo.image_hash}")

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Content-Type"], "video/mp4")
            # Both answer to the same URL, and this is the poorer of the two: a
            # browser that kept it would go on serving an unseekable video
            # after a seekable one exists.
            self.assertEqual(response["Cache-Control"], "no-store")
            self.assertEqual(b"".join(response.streaming_content), b"live")

    def test_the_copy_is_not_written_beside_a_live_stream_that_is_not_ahead(self):
        # The live conversion has to keep ahead of playback. A second ffmpeg
        # started next to it takes a share of the machine away from the one
        # thing somebody is waiting for -- on two cores, half of it, which is
        # enough to make a video that used to start at once look stuck.
        video, gen = _live_conversion([b"a", b"b", b"c"])
        with (
            video,
            gen,
            mock.patch.object(media.transcode_cache, "ensure_cached") as ensure_cached,
        ):
            response = self.client.get(f"/media/photos/{self.photo.image_hash}")

            ensure_cached.assert_not_called()
            chunks = iter(response.streaming_content)
            next(chunks)
            next(chunks)
            ensure_cached.assert_not_called()
            list(chunks)
            ensure_cached.assert_called_once()

    def test_a_viewer_who_leaves_early_still_gets_a_copy_written(self):
        # Closing the response closes the generator, so the copy is asked for
        # whether the video ran to the end or the tab was shut after a second.
        video, gen = _live_conversion([b"a", b"b", b"c"])
        with (
            video,
            gen,
            mock.patch.object(media.transcode_cache, "ensure_cached") as ensure_cached,
        ):
            response = self.client.get(f"/media/photos/{self.photo.image_hash}")

            next(response.streaming_content)
            ensure_cached.assert_not_called()
            response.close()
            ensure_cached.assert_called_once()


@override_settings(SERVE_FRONTEND=True)
class CopyStartsOnceTheLiveConversionIsAheadTest(TranscodingUserTestCase):
    """#2002: the copy no longer waits for the viewer to close the video.

    The live conversion runs at -readrate 2, so it takes half the video's
    length, and the viewer can keep the stream open for all of it. Once the
    live one has finished, or is far enough ahead of anything the viewer can
    have reached, a second ffmpeg no longer takes what playback needs.
    """

    def _play(self, ensure_cached, started=True):
        ensure_cached.return_value = started
        response = self.client.get(f"/media/photos/{self.photo.image_hash}")
        self.addCleanup(response.close)
        return response, iter(response.streaming_content)

    def test_the_copy_starts_while_the_stream_is_still_open(self):
        video, gen = _live_conversion([b"a", b"b", b"c"], copy_can_start=True)
        with (
            video,
            gen,
            mock.patch.object(media.transcode_cache, "ensure_cached") as ensure_cached,
        ):
            response, chunks = self._play(ensure_cached)
            next(chunks)
            next(chunks)

            ensure_cached.assert_called_once_with(self.photo)

            list(chunks)
            response.close()
            ensure_cached.assert_called_once()

    def test_the_copy_is_asked_for_once_and_not_for_every_chunk(self):
        video, gen = _live_conversion([b"a"] * 50, copy_can_start=True)
        with (
            video,
            gen,
            mock.patch.object(media.transcode_cache, "ensure_cached") as ensure_cached,
        ):
            response, chunks = self._play(ensure_cached, started=False)
            for _ in range(49):
                next(chunks)
            ensure_cached.assert_called_once()

            # Turned away (too many conversions, no room): asked again at the end.
            list(chunks)
            self.assertEqual(ensure_cached.call_count, 2)
