from __future__ import annotations

import functools
import json
import os
import shutil
import tempfile
from collections.abc import Mapping, Sequence
from typing import Any
from unittest import mock

from django.test import TestCase, TransactionTestCase, override_settings
from rest_framework.test import APIClient

from api.editing import trims
from api.jobs import store
from api.models import File, Photo, QueuedTask, User
from api.runtime import binaries
from api.tests.utils import create_test_file, create_test_photo, create_test_user
from api.thumbnails import render

SECONDS = 10.0
RATE = 30
GOP = 30


def make_clip(path: str, seconds: float = SECONDS, extra: Sequence[str] = ()) -> None:
    binaries.run_tool(
        "ffmpeg",
        [
            "-nostdin",
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"testsrc2=size=160x120:rate={RATE}:duration={seconds}",
            "-f",
            "lavfi",
            "-i",
            f"sine=frequency=440:duration={seconds}",
            "-c:v",
            "libx264",
            "-g",
            str(GOP),
            "-keyint_min",
            str(GOP),
            "-sc_threshold",
            "0",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            *extra,
            "-shortest",
            path,
        ],
        timeout=120,
    )


@functools.cache
def clip_bytes(name: str = "clip.mp4") -> bytes:
    folder = tempfile.mkdtemp(prefix="librephotos-clip")
    try:
        path = os.path.join(folder, name)
        make_clip(path)
        with open(path, "rb") as handle:
            return handle.read()
    finally:
        shutil.rmtree(folder, True)


def ffprobe(path: str, *args: str) -> dict[str, Any]:
    completed = binaries.run_tool(
        "ffprobe", ["-v", "error", *args, "-of", "json", path], timeout=60, text=True
    )
    answer: dict[str, Any] = json.loads(completed.stdout)
    return answer


def video_packets(path: str) -> list[dict[str, Any]]:
    answer = ffprobe(
        path,
        "-select_streams",
        "v:0",
        "-show_entries",
        "packet=pts_time,dts_time,flags",
    )
    packets: list[dict[str, Any]] = answer["packets"]
    return packets


def stream_info(path: str) -> dict[str, Any]:
    return ffprobe(
        path,
        "-show_entries",
        "format=duration,format_name:stream=codec_type,codec_name,duration,nb_frames",
    )


class TrimmedVideoSetup(TransactionTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.media = tempfile.mkdtemp(prefix="librephotos-trims")
        self.addCleanup(shutil.rmtree, self.media, True)
        for directory in ("thumbnails_big", "square_thumbnails"):
            os.makedirs(os.path.join(self.media, directory))
        overridden = override_settings(
            MEDIA_ROOT=self.media, TRANSCODE_CACHE_ROOT="", SERVE_FRONTEND=True
        )
        overridden.enable()
        self.addCleanup(overridden.disable)
        self.queued: list[tuple[Any, ...]] = []
        real_add = store.add

        def record_cuts(
            func: store.TaskFunc | str,
            args: Sequence[object] = (),
            kwargs: Mapping[str, object] | None = None,
            placement: store.Placement | None = None,
        ) -> QueuedTask | None:
            if func is trims.cut_trim:
                self.queued.append(tuple(args))
                return None
            return real_add(func, args, kwargs, placement)

        patcher = mock.patch.object(store, "add", side_effect=record_cuts)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.owner = create_test_user()
        self.photo = self.make_video(self.owner)
        self.client = APIClient()
        self.client.force_authenticate(user=self.owner)

    def make_video(
        self, owner: User, name: str = "clip.mp4", content: bytes | None = None
    ) -> Photo:
        directory = os.path.join(self.media, "library", str(owner.pk))
        os.makedirs(directory, exist_ok=True)
        main_file = create_test_file(
            os.path.join(directory, name),
            owner,
            content if content is not None else clip_bytes(),
            file_type=File.VIDEO,
        )
        photo = create_test_photo(
            owner=owner, main_file=main_file, video=True, video_length=str(SECONDS)
        )
        render.generate_thumbnail(photo.thumbnail)
        photo.refresh_from_db()
        return photo

    def url(self, photo: Photo | None = None) -> str:
        return f"/api/photos/{(photo or self.photo).pk}/trim/"


class TrimmedVideoTestCase(TrimmedVideoSetup, TestCase):
    def put(self, data: dict[str, Any], photo: Photo | None = None) -> Any:
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.put(self.url(photo), data, format="json")

    def trim(self, start: float, end: float, exact: bool = False) -> Any:
        response = self.put({"start": start, "end": end, "exact": exact})
        self.assertEqual(response.status_code, 200, response.content[:500])
        return response.json()

    def revert(self) -> Any:
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.delete(self.url())

    def run_queued(self) -> None:
        queued, self.queued = self.queued, []
        for args in queued:
            with self.captureOnCommitCallbacks(execute=True):
                trims.cut_trim(*args)
