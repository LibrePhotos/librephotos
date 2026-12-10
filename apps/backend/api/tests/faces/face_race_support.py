from __future__ import annotations

import os
from collections.abc import Callable
from unittest.mock import patch

import numpy as np
from django.test import override_settings
from django.utils import timezone
from PIL import Image, ImageDraw

from api.faces import extractor, photo_faces
from api.faces.geometry import calculate_iou
from api.models import Face, Photo, QueuedTask
from api.tests.queue_recorder import run_queued
from api.tests.scanning.test_replaced_file_rescan import (
    ReplacedFileTestCase,
    _write_image,
)
from api.thumbnails import render

SIZE = (600, 400)
GREEN = (0, 255, 0)

type FaceBox = tuple[int, int, int, int]
type Size = tuple[int, int]


def draw_picture(path: str, seed: int, face: FaceBox, size: Size = SIZE) -> None:
    _write_image(path, seed, size)
    with Image.open(path) as picture:
        picture.load()
    faded = Image.blend(picture, Image.new("RGB", size, (200, 90, 200)), 0.6)
    top, right, bottom, left = face
    ImageDraw.Draw(faded).rectangle((left, top, right - 1, bottom - 1), fill=GREEN)
    faded.save(path, format="PNG")


def face_in(path: str) -> FaceBox | None:
    with Image.open(path) as picture:
        pixels = np.array(picture.convert("RGB")).astype(int)
    marked = (pixels[..., 1] > 200) & (pixels[..., 0] < 90) & (pixels[..., 2] < 90)
    rows, columns = np.nonzero(marked)
    if not len(rows):
        return None
    return (
        int(rows.min()),
        int(columns.max()) + 1,
        int(rows.max()) + 1,
        int(columns.min()),
    )


def encoding_of(path: str) -> np.ndarray:
    with Image.open(path) as picture:
        red, green, blue = picture.convert("RGB").resize((1, 1)).getpixel((0, 0))
    return np.array([red, green, blue, 1.0])


def box_of(face: Face) -> FaceBox:
    return (
        face.location_top,
        face.location_right,
        face.location_bottom,
        face.location_left,
    )


class FaceService:
    def __init__(self) -> None:
        self.during: list[Callable[[], object]] = []
        self.answered = 0

    def change(self) -> None:
        if self.during:
            self.during.pop(0)()

    def detect(self, path: str) -> list[extractor.FaceLocation]:
        self.answered += 1
        box, encoding = face_in(path), encoding_of(path)
        self.change()
        return [] if box is None else [(*box, None, encoding, None)]

    def encode(
        self, path: str, boxes: list[tuple[int, int, int, int]]
    ) -> list[np.ndarray | None]:
        self.answered += 1
        encoding = encoding_of(path)
        self.change()
        return [encoding for _ in boxes]


@override_settings(FEATURE_FACE_DETECTION=True)
class FaceRaceTestCase(ReplacedFileTestCase):
    size: Size = SIZE
    first_face: FaceBox = (60, 260, 180, 140)
    second_face: FaceBox = (200, 520, 340, 380)

    def setUp(self) -> None:
        super().setUp()
        os.makedirs(os.path.join(self.media_root, "faces"), exist_ok=True)
        self.service = FaceService()
        self.regions: list[extractor.FaceLocation] = []
        for target, name, replacement in (
            (extractor, "extract_from_face_service", self.service.detect),
            (extractor, "extract_from_exif", self._regions),
            (photo_faces, "get_face_encodings", self.service.encode),
        ):
            patcher = patch.object(target, name, replacement)
            patcher.start()
            self.addCleanup(patcher.stop)
        draw_picture(self.path, 1, self.first_face, self.size)
        self.photo = self._index()

    def _regions(self, *args: object, **kwargs: object) -> list[extractor.FaceLocation]:
        return list(self.regions)

    def fresh(self) -> Photo:
        return Photo.objects.select_related("thumbnail", "main_file", "owner").get(
            pk=self.photo.pk
        )

    def replace_file(self) -> None:
        draw_picture(self.path, 2, self.second_face, self.size)
        self._scan()
        render.generate_thumbnail(self.fresh().thumbnail)

    def scan_faces(self) -> None:
        photo_faces.extract_faces(self.fresh())

    def next_scan(self) -> None:
        self.run_repairs()
        if self.fresh().faces_scanned_at is None:
            self.scan_faces()

    def run_repairs(self) -> None:
        QueuedTask.objects.open().filter(
            func="api.thumbnails.render.repair_thumbnails"
        ).update(run_after=timezone.now())
        run_queued()

    def big_thumbnail(self) -> str:
        return self.fresh().thumbnail.thumbnail_big.path

    def lose_the_thumbnail(self) -> None:
        os.remove(self.big_thumbnail())

    def faces(self) -> list[Face]:
        return list(Face.objects.filter(photo=self.photo).order_by("pk"))

    def assert_on_the_face(self, *faces: Face) -> None:
        shown = face_in(self.big_thumbnail())
        assert shown is not None
        for face in faces:
            self.assertGreater(
                calculate_iou(box_of(face), shown), 0.85, (box_of(face), shown)
            )

    def assert_one_face_of_the_picture(self) -> Face:
        faces = self.faces()
        self.assertEqual(1, len(faces), [box_of(face) for face in faces])
        self.assert_on_the_face(*faces)
        self.assertTrue(os.path.exists(faces[0].image.path))
        return faces[0]

    def crops_on_disk(self) -> list[str]:
        return sorted(os.listdir(os.path.join(self.media_root, "faces")))
