from __future__ import annotations

import datetime
import re
from pathlib import Path

from django.test import SimpleTestCase

from api.movies import ffmpeg_args, music
from api.movies.probe import audio_input_options
from api.video import ffmpeg_budget

BUILD_SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "ffmpeg" / "build.sh"
FILTER_OPTIONS = ("-vf", "-af", "-filter:v", "-filter:a", "-filter_complex")
ENCODER_OPTIONS = ("-c:v", "-c:a", "-codec:v", "-codec:a", "-vcodec", "-acodec")


def shipped_components() -> dict[str, set[str]]:
    lists: dict[str, set[str]] = {"encoders": set(), "muxers": set(), "filters": set()}
    for line in BUILD_SCRIPT.read_text(encoding="utf-8").splitlines():
        found = re.fullmatch(r"(encoders|muxers|filters)=(.*)", line.strip())
        if found is None:
            continue
        names = (
            found.group(2).replace(f"${found.group(1)},", "").replace("$filters", "")
        )
        lists[found.group(1)].update(name for name in names.split(",") if name)
    return lists


def filter_names(graph: str) -> set[str]:
    names = set()
    for step in re.split(r"[,;]", graph):
        name = re.sub(r"^(\[[^\]]*\])*", "", step.strip()).split("=", 1)[0]
        if name:
            names.add(name)
    return names


def used_components(args: list[str]) -> dict[str, set[str]]:
    used: dict[str, set[str]] = {"encoders": set(), "muxers": set(), "filters": set()}
    last_input = max((i for i, arg in enumerate(args) if arg == "-i"), default=-1)
    for index, arg in enumerate(args[:-1]):
        value = args[index + 1]
        if arg in FILTER_OPTIONS:
            used["filters"] |= filter_names(value)
        elif arg in ENCODER_OPTIONS and value != "copy":
            used["encoders"].add(value)
        elif arg == "-f" and index > last_input:
            used["muxers"].add(value)
    return used


def built_commands() -> list[list[str]]:
    hdr_filter = ffmpeg_args.frame_filter(
        "in.mov", "smpte2084", (1920, 1080), "fill", 1.5
    )
    sdr_filter = ffmpeg_args.frame_filter("in.mp4", "", (1080, 1920), "fit", 0.5)
    return [
        ffmpeg_args.decode_video_args("in.mov", 1.5, 3.0, hdr_filter, 2),
        ffmpeg_args.decode_video_args("in.mp4", 0.0, 3.0, sdr_filter, 2),
        ffmpeg_args.decode_audio_args("in.mp4", 0.5, 2.0),
        ffmpeg_args.decode_audio_args("song.m4a", 0.0, 9.0, audio_input_options()),
        ffmpeg_args.encode_audio_args("sound.m4a"),
        ffmpeg_args.encode_movie_args(
            (1920, 1080),
            "sound.m4a",
            "out.mp4",
            2,
            datetime.datetime(2026, 12, 17, 10, tzinfo=datetime.UTC),
        ),
        music.convert_args("upload.bin", "music.m4a"),
    ]


class ShippedFfmpegTest(SimpleTestCase):
    def test_the_build_script_lists_what_the_parser_reads(self):
        shipped = shipped_components()
        self.assertIn("libx264", shipped["encoders"])
        self.assertIn("avi", shipped["muxers"])
        self.assertIn("setsar", shipped["filters"])
        self.assertNotIn("overlay", shipped["filters"])
        self.assertNotIn("color", shipped["filters"])

    def test_every_command_uses_only_shipped_components(self):
        shipped = shipped_components()
        for args in built_commands():
            used = used_components(args)
            for kind, names in used.items():
                self.assertLessEqual(names, shipped[kind], f"{kind} of {args}")

    def test_the_hdr_decode_tonemaps(self):
        graph = ffmpeg_args.frame_filter(
            "in.mov", "smpte2084", (1920, 1080), "fit", 1.0
        )
        self.assertIn("tonemap", filter_names(graph))

    def test_music_converts_within_the_thread_share(self):
        args = music.convert_args("upload.bin", "music.m4a")
        threads = str(ffmpeg_budget.cpu_share(2))
        before, after = args[: args.index("-i")], args[args.index("-i") :]
        for part in (before, after):
            self.assertEqual(part[part.index("-threads") + 1], threads)
        self.assertEqual(before[before.index("-filter_threads") + 1], threads)
        self.assertEqual(args[args.index("-aac_coder") + 1], "fast")

    def test_music_never_reads_a_playlist(self):
        args = music.convert_args("upload.bin", "music.m4a")
        whitelist = args[args.index("-format_whitelist") + 1].split(",")
        self.assertEqual(args[args.index("-protocol_whitelist") + 1], "file")
        for playlist in ("hls", "concat", "ffconcat", "image2", "lavfi", "tee"):
            self.assertNotIn(playlist, whitelist)
        self.assertIn("-map_metadata", args)
        self.assertIn("-vn", args)
