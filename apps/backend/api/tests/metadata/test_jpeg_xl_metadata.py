import os
import shutil
import struct
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import brotli
import PIL.Image
import pillow_jxl
from django.test import SimpleTestCase

from api.tests.sidecar_client import test_client
from service.exif import jpeg_xl
from service.exif import main as exif_main
from service.exif.jpeg_xl import CONTAINER_SIGNATURE, has_brotli_boxes, unpacked_jpeg_xl

EXIFTOOL = shutil.which("exiftool")
JPEG_XL_FORMAT = pillow_jxl.JpegXLImagePlugin.JXLImageFile.format
TAGS = [
    "File:FileSize",
    "EXIF:DateTimeOriginal",
    "EXIF:Make",
    "EXIF:Model",
    "EXIF:GPSLatitude",
    "EXIF:GPSLongitude",
]


def box_types(data: bytes) -> list[bytes]:
    found = []
    position = len(CONTAINER_SIGNATURE)
    while position + 8 <= len(data):
        size, box_type = struct.unpack(">I4s", data[position : position + 8])
        header = 8
        if size == 1:
            size = struct.unpack(">Q", data[position + 8 : position + 16])[0]
            header = 16
        elif size == 0:
            size = len(data) - position
        if size < header:
            break
        found.append(box_type)
        position += size
    return found


def brob(box_type: bytes, content: bytes) -> bytes:
    payload = box_type + brotli.compress(content)
    return struct.pack(">I4s", len(payload) + 8, b"brob") + payload


class UnpackBudgetTest(SimpleTestCase):
    def setUp(self) -> None:
        self.directory = tempfile.mkdtemp(prefix="librephotos-jxl-budget-")
        self.addCleanup(shutil.rmtree, self.directory, True)
        self.path = os.path.join(self.directory, "boxes.jxl")
        for change in (
            patch.object(tempfile, "tempdir", self.directory),
            patch.object(jpeg_xl, "MAX_UNPACKED_METADATA_BYTES", 1000),
        ):
            change.start()
            self.addCleanup(change.stop)

    def write(self, *boxes: bytes) -> None:
        with open(self.path, "wb") as file:
            file.write(CONTAINER_SIGNATURE + b"".join(boxes))

    def assert_reads_the_original_file(self) -> None:
        with unpacked_jpeg_xl(self.path) as readable:
            self.assertEqual(readable, self.path)
            size = sum(entry.stat().st_size for entry in os.scandir(self.directory))
            self.assertLess(size, 2000)
        self.assertEqual(os.listdir(self.directory), ["boxes.jxl"])

    def test_boxes_within_the_budget_are_unpacked(self) -> None:
        self.write(brob(b"Exif", b"a" * 500), brob(b"xml ", b"b" * 500))
        with unpacked_jpeg_xl(self.path) as readable:
            self.assertNotEqual(readable, self.path)
            with open(readable, "rb") as unpacked:
                self.assertEqual(box_types(unpacked.read()), [b"Exif", b"xml "])
        self.assertEqual(os.listdir(self.directory), ["boxes.jxl"])

    def test_all_boxes_of_a_file_share_one_budget(self) -> None:
        self.write(*[brob(b"Exif", b"a" * 400)] * 10)
        self.assert_reads_the_original_file()

    def test_one_box_over_the_budget_reads_the_original_file(self) -> None:
        self.write(brob(b"xml ", b"b" * 10), brob(b"Exif", b"a" * 1001))
        self.assert_reads_the_original_file()

    def test_a_truncated_box_uses_up_the_budget_too(self) -> None:
        compressor = brotli.Compressor()
        unfinished = compressor.process(b"a" * 600) + compressor.flush()
        payload = b"Exif" + unfinished
        truncated = struct.pack(">I4s", len(payload) + 8, b"brob") + payload
        self.write(brob(b"xml ", b"b" * 10), truncated)
        with unpacked_jpeg_xl(self.path) as readable:
            self.assertNotEqual(readable, self.path)
        self.write(brob(b"xml ", b"b" * 10), truncated, truncated)
        self.assert_reads_the_original_file()


@unittest.skipUnless(EXIFTOOL, "exiftool binary not available")
class JpegXlMetadataTest(SimpleTestCase):
    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        cls.directory = tempfile.mkdtemp(prefix="librephotos-jxl-metadata-")
        cls.addClassCleanup(shutil.rmtree, cls.directory, True)
        cls.jpeg = os.path.join(cls.directory, "camera.jpg")
        PIL.Image.new("RGB", (96, 64), (200, 30, 30)).save(cls.jpeg)
        subprocess.run(
            [
                EXIFTOOL,
                "-overwrite_original",
                "-EXIF:DateTimeOriginal=2021:07:04 12:34:56",
                "-EXIF:Make=Canon",
                "-EXIF:Model=EOS R5",
                "-EXIF:GPSLatitude=52.520008",
                "-EXIF:GPSLatitudeRef=N",
                "-EXIF:GPSLongitude=13.404954",
                "-EXIF:GPSLongitudeRef=E",
                cls.jpeg,
            ],
            check=True,
            capture_output=True,
        )
        cls.jxl = os.path.join(cls.directory, "camera.jxl")
        with PIL.Image.open(cls.jpeg) as image:
            image.save(
                cls.jxl,
                format=JPEG_XL_FORMAT,
                lossless=True,
                use_container=True,
                compress_metadata=True,
                lossless_jpeg=False,
                exif=image.info["exif"],
            )
        cls.sidecar = os.path.join(cls.directory, "camera.xmp")
        with open(cls.sidecar, "w", encoding="utf-8") as sidecar:
            sidecar.write(
                '<x:xmpmeta xmlns:x="adobe:ns:meta/">'
                '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/>'
                "</x:xmpmeta>"
            )
        exif_main.app.config["TESTING"] = True
        exif_main.stop_exiftools()
        cls.addClassCleanup(exif_main.stop_exiftools)

    def test_the_fixture_compresses_its_metadata(self) -> None:
        self.assertTrue(has_brotli_boxes(self.jxl))
        with open(self.jxl, "rb") as compressed:
            self.assertIn(b"brob", box_types(compressed.read()))

    def test_unpacking_turns_the_compressed_metadata_into_plain_boxes(self) -> None:
        with unpacked_jpeg_xl(self.jxl) as unpacked:
            self.assertNotEqual(unpacked, self.jxl)
            with open(unpacked, "rb") as unpacked_file:
                data = unpacked_file.read()
        self.assertFalse(os.path.exists(unpacked))
        self.assertNotIn(b"brob", box_types(data))
        self.assertIn(b"Exif", box_types(data))

    def test_the_service_reads_compressed_metadata(self) -> None:
        response = test_client(exif_main.app).post(
            "/get-tags",
            json={
                "files_by_reverse_priority": [self.jxl, self.sidecar],
                "tags": TAGS,
                "struct": False,
                "origins": True,
            },
        )
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertEqual(
            response.get_json(),
            {
                "values": [
                    os.path.getsize(self.jxl),
                    "2021:07:04 12:34:56",
                    "Canon",
                    "EOS R5",
                    52.520008,
                    13.404954,
                ],
                "origins": [0, 0, 0, 0, 0, 0],
            },
        )

    def test_ungrouped_file_tags_describe_the_original_file(self) -> None:
        for struct_read in (False, True):
            with self.subTest(struct=struct_read):
                response = test_client(exif_main.app).post(
                    "/get-tags",
                    json={
                        "files_by_reverse_priority": [self.jxl],
                        "tags": ["FileName", "Directory", "Make"],
                        "struct": struct_read,
                    },
                )
                name, directory, make = response.get_json()["values"]
                self.assertEqual(name, "camera.jxl")
                self.assertTrue(os.path.samefile(directory, self.directory))
                self.assertEqual(make, "Canon")

    def test_all_tags_shows_compressed_metadata(self) -> None:
        response = test_client(exif_main.app).post("/all-tags", json={"path": self.jxl})
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        groups = {
            group["name"]: group["tags"] for group in response.get_json()["groups"]
        }
        self.assertEqual(groups["IFD0"]["Make"], "Canon")
        self.assertEqual(groups["IFD0"]["Model"], "EOS R5")
        self.assertEqual(groups["ExifIFD"]["DateTimeOriginal"], "2021:07:04 12:34:56")
