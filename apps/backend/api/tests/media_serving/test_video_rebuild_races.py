import os
import subprocess
import tempfile
from unittest import mock

from django.test import TestCase, override_settings

from api.models import File, Thumbnail
from api.runtime import binaries
from api.runtime.features import forget_site_switches
from api.tests.queue_recorder import queued_calls
from api.tests.utils import create_test_photo, create_test_user
from api.thumbnails import render
from api.video import color

BIG = os.path.join("thumbnails_big", "{}.webp")
CLIP = os.path.join("square_thumbnails", "{}.mp4")


class FakeFfmpeg:
    def __init__(self):
        self.after_input_read = None

    def __call__(self, tool, args, **kwargs):
        source, output = args[args.index("-i") + 1], args[-1]
        if not os.path.exists(source):
            raise binaries.ToolFailedError(tool, 1, "No such file or directory")
        with open(source, "rb") as handle:
            content = handle.read()
        if self.after_input_read is not None:
            run, self.after_input_read = self.after_input_read, None
            run()
        with open(output, "wb") as handle:
            handle.write(content)
        return subprocess.CompletedProcess(args, 0, b"", b"")


class VideoRebuildRaceTest(TestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.media = media.name
        settings = override_settings(MEDIA_ROOT=self.media)
        settings.enable()
        self.addCleanup(settings.disable)
        for folder in ("thumbnails_big", "square_thumbnails"):
            os.makedirs(os.path.join(self.media, folder))
        forget_site_switches()
        self.addCleanup(forget_site_switches)
        self.ffmpeg = FakeFfmpeg()
        for patcher in (
            mock.patch.object(render.binaries, "run_tool", self.ffmpeg),
            mock.patch.object(color, "h264_video_args", return_value=[]),
            mock.patch.object(color, "video_filter", return_value=None),
            mock.patch.object(color, "probe", return_value=None),
            mock.patch.object(render, "_write_static_thumbnails", write_still),
            mock.patch.object(render, "calculate_aspect_ratio"),
            mock.patch.object(render, "refresh_perceptual_hash"),
            mock.patch.object(render, "refresh_thumbhash"),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.photo = create_test_photo(owner=create_test_user(), video=True)
        self.source = os.path.join(self.media, "clip.mov")
        self.write_source(b"first video")
        File.objects.filter(pk=self.photo.main_file_id).update(path=self.source)
        render.regenerate_thumbnails(self.loaded())

    def write_source(self, content):
        with open(self.source, "wb") as handle:
            handle.write(content)

    def loaded(self):
        return Thumbnail.objects.select_related("photo__main_file").get(
            photo=self.photo
        )

    def shown(self):
        shown = {}
        for name, path in (("big", BIG), ("clip", CLIP)):
            full = os.path.join(self.media, path.format(self.photo.image_hash))
            shown[name] = None
            if os.path.exists(full):
                with open(full, "rb") as handle:
                    shown[name] = handle.read()
        return shown

    def run_repairs(self):
        for call in queued_calls():
            if call.func == "api.thumbnails.render.repair_thumbnails":
                render.repair_thumbnails(*call.args)

    def test_a_rebuild_of_the_replaced_video_does_not_overwrite_the_new_one(self):
        slow = self.loaded()

        def replaced_and_rebuilt():
            self.write_source(b"second video")
            render.regenerate_thumbnails(self.loaded())

        self.ffmpeg.after_input_read = replaced_and_rebuilt
        render.regenerate_thumbnails(slow)

        self.assertEqual(
            {"big": b"second video", "clip": b"second video"}, self.shown()
        )

    def test_a_video_moved_during_its_rebuild_keeps_a_thumbnail(self):
        loaded = self.loaded()
        moved = os.path.join(self.media, "moved.mov")

        def move():
            os.replace(self.source, moved)
            File.objects.filter(pk=self.photo.main_file_id).update(path=moved)

        self.ffmpeg.after_input_read = move
        with self.assertRaises(render.VideoThumbnailError):
            render.regenerate_thumbnails(loaded)

        self.assertEqual({"big": b"first video", "clip": b"first video"}, self.shown())
        row = Thumbnail.objects.get(photo=self.photo)
        self.assertGreater(row.render_version, row.rendered_version)
        self.run_repairs()
        row.refresh_from_db()
        self.assertEqual(row.render_version, row.rendered_version)
        self.assertEqual({"big": b"first video", "clip": b"first video"}, self.shown())

    def test_a_killed_rebuild_leaves_the_old_thumbnails_and_a_repair(self):
        self.write_source(b"second video")

        def kill():
            raise SystemExit

        self.ffmpeg.after_input_read = kill
        with self.assertRaises(SystemExit):
            render.regenerate_thumbnails(self.loaded())

        self.assertEqual({"big": b"first video", "clip": b"first video"}, self.shown())
        self.run_repairs()
        self.assertEqual(
            {"big": b"second video", "clip": b"second video"}, self.shown()
        )

    def test_a_poster_made_from_the_old_frame_is_dropped(self):
        still = os.path.join(
            self.media, "square_thumbnails", self.photo.image_hash + ".webp"
        )
        os.remove(still)
        Thumbnail.objects.filter(photo=self.photo).update(video_poster=False)
        loaded = self.loaded()

        def rebuild_meanwhile(input_path, targets, big_source, local_orientation):
            with open(big_source, "rb") as handle:
                old_frame = handle.read()
            with mock.patch.object(render, "_write_static_thumbnails", write_still):
                self.write_source(b"second video")
                render.regenerate_thumbnails(self.loaded())
            for path in targets.values():
                with open(path, "wb") as handle:
                    handle.write(old_frame)

        with mock.patch.object(render, "_write_static_thumbnails", rebuild_meanwhile):
            render.create_video_posters(loaded)

        with open(still, "rb") as handle:
            self.assertEqual(b"second video", handle.read())

    def test_an_unreadable_video_is_repaired_without_an_error(self):
        self.write_source(b"second video")
        Thumbnail.objects.filter(photo=self.photo).update(render_version=9)
        with (
            mock.patch.object(
                render,
                "create_thumbnail_for_video",
                side_effect=render.UnreadableVideoError("moov"),
            ),
            self.assertNoLogs("api", "ERROR"),
        ):
            render.repair_thumbnails(self.photo.pk, 9)
        self.assertEqual({"big": b"first video", "clip": b"first video"}, self.shown())


def write_still(input_path, targets, big_source, local_orientation):
    with open(big_source, "rb") as handle:
        content = handle.read()
    for path in targets.values():
        with open(path, "wb") as handle:
            handle.write(content)
