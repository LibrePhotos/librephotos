from __future__ import annotations

import io
import json
import os
import shutil
import tempfile
from typing import Any, ClassVar

import numpy as np
import PIL.Image
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.models import Photo, User
from api.runtime import binaries
from api.tests.utils import create_test_file, create_test_photo, create_test_user

RED = (204, 51, 51)
BLUE = (51, 102, 204)


def ffmpeg(*args: str) -> None:
    binaries.run_tool(
        "ffmpeg", ["-hide_banner", "-v", "error", "-y", *args], timeout=120
    )


def make_video(
    path: str,
    seconds: float,
    rgb: tuple[int, int, int],
    size: tuple[int, int] = (320, 240),
    tone: int | None = 440,
) -> str:
    color = "0x{:02X}{:02X}{:02X}".format(*rgb)
    args = [
        "-f",
        "lavfi",
        "-i",
        f"color=c={color}:s={size[0]}x{size[1]}:r=30:d={seconds},format=rgb24",
    ]
    if tone is not None:
        args += ["-f", "lavfi", "-i", f"sine=f={tone}:d={seconds}:r=48000"]
    args += [
        "-vf",
        "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-colorspace",
        "bt709",
        "-c:v",
        "libx264",
        "-crf",
        "8",
    ]
    if tone is not None:
        args += ["-c:a", "aac", "-shortest"]
    ffmpeg(*args, path)
    return path


def make_song(path: str, seconds: float, tone: int = 660) -> str:
    ffmpeg(
        "-f",
        "lavfi",
        "-i",
        f"sine=f={tone}:d={seconds}:r=44100",
        "-c:a",
        "aac",
        "-f",
        "ipod",
        path,
    )
    return path


def jpeg(rgb: tuple[int, int, int], size: tuple[int, int] = (400, 300)) -> bytes:
    pixels = np.zeros((size[1], size[0], 3), dtype=np.uint8)
    pixels[:] = rgb
    buffer = io.BytesIO()
    PIL.Image.fromarray(pixels).save(buffer, "JPEG", quality=98, subsampling=0)
    return buffer.getvalue()


def png(pixels: np.ndarray) -> bytes:
    buffer = io.BytesIO()
    PIL.Image.fromarray(pixels, "RGBA").save(buffer, "PNG")
    return buffer.getvalue()


def probe(path: str) -> dict[str, Any]:
    result = binaries.run_tool(
        "ffprobe",
        ["-v", "error", "-show_streams", "-show_format", "-of", "json", path],
        timeout=60,
    )
    parsed: dict[str, Any] = json.loads(result.stdout)
    return parsed


def video_photo(user: User, source: str, seconds: float, folder: str) -> Photo:
    with open(source, "rb") as handle:
        content = handle.read()
    target = os.path.join(folder, f"{os.urandom(6).hex()}.mp4")
    main_file = create_test_file(target, user, content)
    return create_test_photo(
        owner=user, main_file=main_file, video=True, video_length=str(seconds)
    )


def image_photo(user: User, rgb: tuple[int, int, int], folder: str) -> Photo:
    target = os.path.join(folder, f"{os.urandom(6).hex()}.jpg")
    main_file = create_test_file(target, user, jpeg(rgb))
    return create_test_photo(owner=user, main_file=main_file)


class MovieTestCase(TestCase):
    clips: ClassVar[str]
    red_clip: ClassVar[str]
    blue_clip: ClassVar[str]
    song: ClassVar[str]

    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        cls.clips = tempfile.mkdtemp(prefix="movie-clips-")
        cls.red_clip = make_video(os.path.join(cls.clips, "red.mp4"), 2, RED)
        cls.blue_clip = make_video(
            os.path.join(cls.clips, "blue.mp4"), 2, BLUE, tone=880
        )
        cls.song = make_song(os.path.join(cls.clips, "song.m4a"), 6)

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(cls.clips, ignore_errors=True)
        super().tearDownClass()

    def setUp(self) -> None:
        super().setUp()
        self.media = tempfile.mkdtemp(prefix="movie-media-")
        self.library = tempfile.mkdtemp(prefix="movie-library-")
        self.addCleanup(shutil.rmtree, self.media, True)
        self.addCleanup(shutil.rmtree, self.library, True)
        overridden = override_settings(MEDIA_ROOT=self.media, SERVE_FRONTEND=True)
        overridden.enable()
        self.addCleanup(overridden.disable)
        self.user = create_test_user(scan_directory=self.library)
        self.other = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.red = video_photo(self.user, self.red_clip, 2.0, self.library)
        self.blue = video_photo(self.user, self.blue_clip, 2.0, self.library)
        self.still = image_photo(self.user, (40, 160, 90), self.library)

    def create(self, photos: list[Photo], **fields: Any) -> dict[str, Any]:
        body = {"title": "Summer", "photo_ids": [str(p.pk) for p in photos], **fields}
        response = self.client.post("/api/movies/", body, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        created: dict[str, Any] = response.json()
        return created

    def save(
        self, movie: dict[str, Any], document: dict[str, Any], **fields: Any
    ) -> Any:
        body = {
            "title": movie["title"],
            "document": document,
            "base_version": movie["version"],
            **fields,
        }
        return self.client.put(f"/api/movies/{movie['id']}/", body, format="json")
