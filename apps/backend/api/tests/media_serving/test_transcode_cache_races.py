import os
import threading
from types import SimpleNamespace
from unittest import mock

from django.test import override_settings

from api.runtime import binaries
from api.tests.media_serving.test_transcode_cache import CacheDirectoryTestCase, _write
from api.video import transcode_cache
from librephotos import instance_lock

RACER = "racer"
WAIT_SECONDS = 60


def video(source, image_hash):
    return SimpleNamespace(
        image_hash=image_hash,
        owner_id=None,
        video_length=10,
        video_color_transfer="bt709",
        main_file=SimpleNamespace(path=source),
    )


def ffmpeg_exits_zero():
    process = SimpleNamespace(returncode=0, kill=lambda: None, wait=lambda: 0)
    return (
        mock.patch.object(binaries, "start_tool", return_value=process),
        mock.patch.object(binaries, "wait", return_value=0),
    )


class TranscodeCacheRaceTest(CacheDirectoryTestCase):
    def setUp(self):
        super().setUp()
        self.source = _write(os.path.join(self.directory.name, "source.mov"))
        self.started = []

    def record(self, command, part, final, root):
        self.started.append((command, part, final))

    def parts(self):
        return sorted(
            name
            for name in os.listdir(self.root)
            if name.endswith(transcode_cache.PART_SUFFIX)
        )

    @override_settings(TRANSCODE_CACHE_MAX_CONCURRENT=2)
    def test_a_conversion_discarded_meanwhile_does_not_publish_the_next_ones_file(
        self,
    ):
        photo = video(self.source, "a" * 32)
        self.assertTrue(transcode_cache.ensure_cached(photo, start=self.record))
        first_command, first_part, final = self.started[0]
        _write(first_part, b"complete conversion of the first play")

        transcode_cache.discard(photo.image_hash)
        self.assertTrue(transcode_cache.ensure_cached(photo, start=self.record))
        _, second_part, _ = self.started[1]
        _write(second_part, b"half writ")

        start_tool, wait = ffmpeg_exits_zero()
        with start_tool, wait:
            published = transcode_cache.run_transcode(
                first_command, first_part, final, self.root
            )

        self.assertFalse(published)
        self.assertIsNone(transcode_cache.cached_path(photo))
        with open(second_part, "rb") as handle:
            self.assertEqual(b"half writ", handle.read())

        with start_tool, wait:
            self.assertTrue(
                transcode_cache.run_transcode(
                    self.started[1][0], second_part, final, self.root
                )
            )
        self.assertEqual(final, transcode_cache.cached_path(photo))

    def test_two_claims_at_once_keep_to_the_concurrency_cap(self):
        photo = video(self.source, "a" * 32)
        other = video(self.source, "b" * 32)
        racer_waits_or_ends = threading.Event()
        answers = {}
        real_try_lock = instance_lock.try_lock
        real_make_room = transcode_cache.make_room
        racers = []

        def try_lock(handle):
            taken = real_try_lock(handle)
            if not taken and threading.current_thread().name == RACER:
                racer_waits_or_ends.set()
            return taken

        def racer():
            try:
                answers[RACER] = transcode_cache.ensure_cached(other, start=self.record)
            finally:
                racer_waits_or_ends.set()

        def make_room_while_another_claims(root, wanted):
            if not racers:
                thread = threading.Thread(target=racer, name=RACER)
                racers.append(thread)
                thread.start()
                self.assertTrue(racer_waits_or_ends.wait(WAIT_SECONDS))
            return real_make_room(root, wanted)

        with (
            mock.patch.object(
                transcode_cache, "try_lock", side_effect=try_lock, create=True
            ),
            mock.patch.object(
                transcode_cache,
                "make_room",
                side_effect=make_room_while_another_claims,
            ),
        ):
            first = transcode_cache.ensure_cached(photo, start=self.record)
            racers[0].join(WAIT_SECONDS)

        self.assertTrue(first)
        self.assertEqual({RACER: False}, answers)
        self.assertEqual(1, len(self.parts()))
