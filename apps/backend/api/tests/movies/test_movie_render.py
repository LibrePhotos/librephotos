from __future__ import annotations

import datetime
import os
import shutil
import tempfile
from typing import Any, ClassVar

import cv2
import numpy as np
from django.test import SimpleTestCase

from api.models.long_running_job import JobCancelledError
from api.movies import avi, ffmpeg_args, frames
from api.movies.document import parse_document
from api.movies.renderer import Job, Plan, StillInput, VideoInput, render
from api.movies.timeline import build
from api.runtime import binaries
from api.tests.movies.fixtures import BLUE, RED, make_song, make_video, png, probe

PHOTO = "4f1c2d3e-0000-4000-8000-000000000001"
GREEN = (40, 160, 90)


def video(clip_id: str, **fields: Any) -> dict[str, Any]:
    clip = {
        "id": clip_id,
        "photo_id": PHOTO,
        "kind": "video",
        "start": 0,
        "end": 2,
        "speed": 1,
        "volume": 1,
        "fit": "fit",
        "dissolve": 0,
    }
    clip.update(fields)
    return clip


def still(clip_id: str, **fields: Any) -> dict[str, Any]:
    clip = {
        "id": clip_id,
        "photo_id": PHOTO,
        "kind": "photo",
        "duration": 1,
        "fit": "fill",
        "dissolve": 0,
    }
    clip.update(fields)
    return clip


def decoded_frames(path: str) -> list[np.ndarray]:
    graph = ffmpeg_args.frame_filter(path, "", (1920, 1080), "fit", 1.0)
    args = ffmpeg_args.decode_video_args(path, 0, 3600, graph, 2)
    process = binaries.start_tool(
        "ffmpeg", args, stdout=binaries.PIPE, stderr=binaries.DEVNULL
    )
    assert process.stdout is not None
    pictures = []
    for chunk in avi.stream_chunks(process.stdout, (b"dc", b"db")):
        bgr = cv2.imdecode(np.frombuffer(chunk, np.uint8), cv2.IMREAD_COLOR)
        pictures.append(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
    binaries.wait(process, timeout=60)
    return pictures


def decoded_sound(path: str) -> np.ndarray:
    args = ffmpeg_args.decode_audio_args(path, 0, 3600)
    process = binaries.start_tool(
        "ffmpeg", args, stdout=binaries.PIPE, stderr=binaries.DEVNULL
    )
    assert process.stdout is not None
    data = b"".join(avi.stream_chunks(process.stdout, (b"wb",)))
    binaries.wait(process, timeout=60)
    return np.frombuffer(data, dtype="<i2").reshape(-1, 2).astype(np.float32) / 32768


def near(pixel: np.ndarray, rgb: tuple[int, int, int], tolerance: int = 4) -> bool:
    return all(abs(int(a) - b) <= tolerance for a, b in zip(pixel, rgb, strict=True))


def dominant_hz(samples: np.ndarray) -> float:
    mono = samples.mean(axis=1)
    spectrum = np.abs(np.fft.rfft(mono * np.hanning(len(mono))))
    return float(np.argmax(spectrum) * 48000 / len(mono))


def loudness(samples: np.ndarray) -> float:
    return float(np.sqrt(np.mean(samples**2)))


class MovieRenderTest(SimpleTestCase):
    folder: ClassVar[str]
    red: ClassVar[str]
    blue: ClassVar[str]
    song: ClassVar[str]

    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        cls.folder = tempfile.mkdtemp(prefix="movie-render-")
        cls.red = make_video(os.path.join(cls.folder, "red.mp4"), 2, RED)
        cls.blue = make_video(os.path.join(cls.folder, "blue.mp4"), 2, BLUE, tone=None)
        cls.song = make_song(os.path.join(cls.folder, "song.m4a"), 8)

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(cls.folder, ignore_errors=True)
        super().tearDownClass()

    def render(
        self,
        raw: dict[str, Any],
        inputs: tuple[VideoInput | StillInput, ...],
        titles: dict[str, str] | None = None,
        music: str | None = None,
        check: Any = None,
    ) -> str:
        document = parse_document({"version": 1, "aspect": "16:9", **raw})
        work = tempfile.mkdtemp(dir=self.folder)
        output = os.path.join(work, "movie.mp4")
        plan = Plan(document, build(document), inputs, titles or {}, music)
        job = Job(
            folder=os.path.join(work, "work"),
            output=output,
            threads=2,
            created=datetime.datetime(2026, 12, 17, 10, tzinfo=datetime.UTC),
            progress=lambda percent: None,
            check=check or (lambda: None),
        )
        render(plan, job)
        return output

    def red_input(self) -> VideoInput:
        return VideoInput(self.red, "", True)

    def blue_input(self) -> VideoInput:
        return VideoInput(self.blue, "", False)

    def test_clips_dissolve_and_colours_survive(self):
        output = self.render(
            {"clips": [video("a", dissolve=1), video("b")]},
            (self.red_input(), self.blue_input()),
        )
        info = probe(output)
        streams = {stream["codec_type"]: stream for stream in info["streams"]}
        self.assertEqual(streams["video"]["codec_name"], "h264")
        self.assertEqual(streams["video"]["pix_fmt"], "yuv420p")
        self.assertEqual(streams["video"]["color_space"], "bt709")
        self.assertEqual(streams["video"]["color_range"], "tv")
        self.assertEqual(int(streams["video"]["nb_frames"]), 90)
        self.assertAlmostEqual(float(streams["audio"]["duration"]), 3.0, delta=0.03)
        pictures = decoded_frames(output)
        self.assertEqual(len(pictures), 90)
        centre = (540, 960)
        self.assertTrue(near(pictures[10][centre], RED), pictures[10][centre])
        self.assertTrue(near(pictures[80][centre], BLUE), pictures[80][centre])
        middle = tuple((r + b) // 2 for r, b in zip(RED, BLUE, strict=True))
        self.assertTrue(near(pictures[45][centre], middle, 6), pictures[45][centre])

    def test_fit_letterboxes_and_fill_crops(self):
        picture = np.zeros((300, 400, 3), dtype=np.uint8)
        picture[:] = GREEN[::-1]
        output = self.render(
            {
                "clips": [
                    video("a", end=1),
                    still("b", fit="fit"),
                    still("c", fit="fill"),
                ]
            },
            (
                self.red_input(),
                StillInput(lambda: frames.fitted(picture, (1920, 1080), "fit")),
                StillInput(lambda: frames.fitted(picture, (1920, 1080), "fill")),
            ),
        )
        pictures = decoded_frames(output)
        self.assertEqual(len(pictures), 90)
        self.assertTrue(near(pictures[15][540, 20], (0, 0, 0)), pictures[15][540, 20])
        self.assertTrue(near(pictures[15][540, 960], RED))
        self.assertTrue(near(pictures[45][540, 20], (0, 0, 0)))
        self.assertTrue(near(pictures[45][540, 960], GREEN))
        self.assertTrue(near(pictures[75][540, 20], GREEN))

    def test_a_title_shows_for_its_span_only(self):
        pixels = np.zeros((1080, 1920, 4), dtype=np.uint8)
        pixels[500:580, 900:1020] = (255, 255, 255, 255)
        pixels[700:760, 1100:1200] = (255, 255, 0, 128)
        path = os.path.join(self.folder, "title.png")
        with open(path, "wb") as handle:
            handle.write(png(pixels))
        raw = {
            "clips": [video("a")],
            "titles": [
                {
                    "id": "t1",
                    "clip_id": "a",
                    "offset": 0.5,
                    "duration": 1,
                    "text": "Hi",
                    "size": "large",
                    "position": "center",
                }
            ],
        }
        pictures = decoded_frames(self.render(raw, (self.red_input(),), {"t1": path}))
        self.assertTrue(near(pictures[30][540, 960], (255, 255, 255), 6))
        blended = tuple(
            (y * 128 + r * 127) // 255 for y, r in zip((255, 255, 0), RED, strict=True)
        )
        self.assertTrue(
            near(pictures[30][730, 1150], blended, 6), pictures[30][730, 1150]
        )
        self.assertTrue(near(pictures[10][540, 960], RED))
        self.assertTrue(near(pictures[50][540, 960], RED))

    def test_speed_keeps_the_pitch(self):
        output = self.render({"clips": [video("a", speed=2)]}, (self.red_input(),))
        sound = decoded_sound(output)
        self.assertAlmostEqual(len(sound) / 48000, 1.0, delta=0.03)
        self.assertAlmostEqual(dominant_hz(sound[4800:-4800]), 440, delta=8)

    def test_music_mixes_under_the_clip_and_fades_out(self):
        output = self.render(
            {
                "clips": [video("a", volume=0), still("b", duration=2)],
                "music": {"volume": 0.5, "start": 1, "fade_out": True},
            },
            (self.red_input(), StillInput(lambda: frames.black((1920, 1080)))),
            music=self.song,
        )
        sound = decoded_sound(output)
        self.assertAlmostEqual(len(sound) / 48000, 4.0, delta=0.03)
        self.assertAlmostEqual(dominant_hz(sound[48000:96000]), 660, delta=8)
        steady = loudness(sound[24000:48000])
        song = decoded_sound(self.song)
        self.assertAlmostEqual(steady / loudness(song[72000:96000]), 0.5, delta=0.05)
        self.assertLess(loudness(sound[-4800:]), steady * 0.2)

    def test_clip_sound_is_kept_at_its_volume(self):
        quiet = self.render({"clips": [video("a", volume=0.5)]}, (self.red_input(),))
        loud = self.render({"clips": [video("a", volume=1)]}, (self.red_input(),))
        ratio = loudness(decoded_sound(quiet)) / loudness(decoded_sound(loud))
        self.assertAlmostEqual(ratio, 0.5, delta=0.05)

    def test_a_cancelled_render_stops(self):
        calls = []

        def check() -> None:
            calls.append(1)
            if len(calls) > 20:
                raise JobCancelledError("cancelled")

        with self.assertRaises(JobCancelledError):
            self.render(
                {"clips": [video("a"), video("b")]},
                (self.red_input(), self.blue_input()),
                check=check,
            )
