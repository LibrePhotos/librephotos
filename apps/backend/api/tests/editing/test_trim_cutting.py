from __future__ import annotations

import os
import shutil
import tempfile
from unittest import mock

from django.test import SimpleTestCase

from api.editing import trims
from api.models import Photo
from api.runtime import binaries
from api.tests.editing.trimmed_video import (
    GOP,
    RATE,
    SECONDS,
    make_clip,
    stream_info,
    video_packets,
)


class TrimCuttingTest(SimpleTestCase):
    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        cls.folder = tempfile.mkdtemp(prefix="librephotos-cut")
        cls.source = os.path.join(cls.folder, "clip.mp4")
        make_clip(cls.source)

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(cls.folder, True)
        super().tearDownClass()

    def output(self, name: str) -> str:
        path = os.path.join(self.folder, name)
        self.addCleanup(lambda: os.path.exists(path) and os.remove(path))
        return path

    def test_probe_reads_length_and_size(self):
        probed = trims.probe(self.source)
        assert probed is not None
        self.assertAlmostEqual(probed.duration, SECONDS, delta=0.1)
        self.assertEqual((probed.width, probed.height), (160, 120))

    def test_the_keyframe_at_or_before_the_start(self):
        probed = trims.probe(self.source)
        assert probed is not None
        for start, keyframe in ((2.5, 2.0), (2.0, 2.0), (0.4, 0.0), (9.9, 9.0)):
            with self.subTest(start=start):
                found = trims.keyframe_at_or_before(
                    self.source, probed.start_time, start
                )
                assert found is not None
                self.assertAlmostEqual(found, keyframe, delta=0.01)

    def test_a_long_gop_is_found_by_reading_further_back(self):
        source = self.output("long-gop.mp4")
        binaries.run_tool(
            "ffmpeg",
            [
                "-v",
                "error",
                "-y",
                "-i",
                self.source,
                "-c:v",
                "libx264",
                "-g",
                str(RATE * 20),
                "-keyint_min",
                str(RATE * 20),
                "-sc_threshold",
                "0",
                "-an",
                source,
            ],
            timeout=120,
        )
        self.assertEqual(trims.keyframe_at_or_before(source, 0.0, 9.5), 0.0)

    def test_a_copied_cut_holds_no_footage_from_before_its_start(self):
        part = self.output("copied.mp4")
        trim = trims.Trim(2.0, 6.0, False)
        binaries.run_tool(
            "ffmpeg", trims.copy_command(self.source, part, trim, "mp4"), timeout=60
        )
        packets = video_packets(part)
        self.assertIn("K", packets[0]["flags"])
        self.assertTrue(all(float(packet["pts_time"]) >= 0 for packet in packets))
        self.assertAlmostEqual(len(packets) / RATE, 4.0, delta=GOP / RATE / 10 + 0.1)
        info = stream_info(part)
        video = next(s for s in info["streams"] if s["codec_type"] == "video")
        self.assertAlmostEqual(
            int(video["nb_frames"]) / RATE, float(video["duration"]), delta=0.05
        )
        self.assertEqual({s["codec_name"] for s in info["streams"]}, {"h264", "aac"})

    def test_an_exact_cut_starts_where_asked(self):
        part = self.output("exact.mp4")
        trim = trims.Trim(2.5, 6.0, True)
        binaries.run_tool(
            "ffmpeg", trims.exact_command(self.source, part, trim, ""), timeout=120
        )
        packets = video_packets(part)
        self.assertAlmostEqual(len(packets) / RATE, 3.5, delta=0.1)
        info = stream_info(part)
        self.assertIn("mp4", info["format"]["format_name"])
        self.assertEqual({s["codec_name"] for s in info["streams"]}, {"h264", "aac"})

    def test_the_exact_cut_uses_only_shipped_filters_and_encoders(self):
        command = trims.exact_command(
            self.source, "out.mp4", trims.Trim(1, 2, True), ""
        )
        shipped_filters = {
            "format",
            "scale",
            "zscale",
            "tonemap",
            "setsar",
            "setdar",
        }
        chain = command[command.index("-filter:v") + 1]
        used = {step.split("=", 1)[0] for step in chain.split(",")}
        self.assertLessEqual(used, shipped_filters)
        self.assertEqual(command[command.index("-c:v") + 1], "libx264")
        self.assertEqual(command[command.index("-c:a") + 1], "aac")
        self.assertEqual(command[command.index("-f") + 1], "mp4")

    def test_copy_muxers_are_shipped(self):
        shipped = {"mp4", "mov", "matroska", "webm"}
        self.assertLessEqual(
            {muxer for muxer, _ in trims.COPY_MUXERS.values()}, shipped
        )


class PlannedTrimTest(SimpleTestCase):
    def planned(self, start: float, end: float) -> trims.Trim:
        with (
            mock.patch.object(trims, "video_file", return_value="clip.mp4"),
            mock.patch.object(
                trims, "probe", return_value=trims.Probed(0.0, 10.0, 160, 120)
            ),
            mock.patch.object(trims, "keyframe_at_or_before", return_value=0.0),
        ):
            trim, _ = trims.planned_trim(Photo(), start, end, False)
        return trim

    def test_a_fast_cut_that_would_keep_the_whole_video_is_cut_exactly(self):
        self.assertEqual(self.planned(0.5, 10.0), trims.Trim(0.5, 10.0, True))

    def test_a_fast_cut_moved_back_to_the_first_keyframe_stays_fast(self):
        self.assertEqual(self.planned(0.5, 8.0), trims.Trim(0.0, 8.0, False))
