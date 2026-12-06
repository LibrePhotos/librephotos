import errno
import io
import logging
import os
import struct
import tempfile
from unittest import mock

import PIL.Image
import pyvips
import requests
from django.test import SimpleTestCase, TestCase
from PIL import WmfImagePlugin

from api.directory_watcher import processing_jobs
from api.duplicates import perceptual_hash
from api.models import Thumbnail
from api.models.thumbnail import thumbnail_path
from api.photos.media_files import is_valid_media
from api.tests.utils import create_test_photo, create_test_user
from api.thumbnails import decoding, render
from api.thumbnails.unreadable import UnreadableImageError, undecodable

ORIENTATION = 0x0112


def _placeable_wmf(path: str) -> str:
    header = struct.pack(
        "<IHhhhhHIH", 0x9AC6CDD7, 0, 0, 0, 1000, 800, 1440, 0, 0
    ).ljust(22, b"\0")
    standard = struct.pack("<HHHIHIH", 1, 9, 0x300, 40, 0, 0, 0)
    with open(path, "wb") as handle:
        handle.write(header + standard + b"\0" * 64)
    return path


def _folder(case: SimpleTestCase) -> str:
    folder = tempfile.TemporaryDirectory()
    case.addCleanup(folder.cleanup)
    return folder.name


class MetafileWithoutLoaderTest(TestCase):
    def setUp(self) -> None:
        self.wmf = _placeable_wmf(os.path.join(_folder(self), "drawing.wmf"))
        no_loader = mock.patch.object(WmfImagePlugin.WmfStubImageFile, "_handler", None)
        no_loader.start()
        self.addCleanup(no_loader.stop)

    def test_pillow_identifies_it(self) -> None:
        with PIL.Image.open(self.wmf) as image:
            self.assertEqual(image.format, "WMF")

    def test_the_scan_does_not_take_it(self) -> None:
        self.assertFalse(decoding.can_decode(self.wmf))
        self.assertFalse(is_valid_media(self.wmf, create_test_user()))

    def test_a_thumbnail_of_it_is_an_unreadable_image(self) -> None:
        with self.assertRaises(UnreadableImageError):
            decoding.thumbnail(self.wmf, 100)

    def test_its_failure_is_a_warning(self) -> None:
        with self.assertRaises(UnreadableImageError) as raised:
            decoding.thumbnail(self.wmf, 100)

        with self.assertLogs("test", "WARNING") as logs:
            render.log_media_failure(logging.getLogger("test"), raised.exception, "x")

        self.assertEqual([record.levelname for record in logs.records], ["WARNING"])


class PillowDecodeTest(SimpleTestCase):
    def setUp(self) -> None:
        self.folder = _folder(self)

    def _jpeg(self, orientation: int) -> str:
        path = os.path.join(self.folder, f"o{orientation}.jpg")
        exif = PIL.Image.Exif()
        exif[ORIENTATION] = orientation
        PIL.Image.new("RGB", (400, 200), "olive").save(path, exif=exif)
        return path

    def test_it_decodes_at_the_height_it_is_asked_for(self) -> None:
        for orientation, size in ((1, (200, 100)), (6, (50, 100))):
            with self.subTest(orientation=orientation):
                image = decoding._pillow_to_vips(self._jpeg(orientation), 100)

                self.assertEqual((image.width, image.height), size)

    def test_without_a_height_it_keeps_the_whole_picture(self) -> None:
        image = decoding._pillow_to_vips(self._jpeg(6))

        self.assertEqual((image.width, image.height), (200, 400))

    def test_a_missing_file_is_not_an_unreadable_image(self) -> None:
        with self.assertRaises(FileNotFoundError):
            decoding.thumbnail(os.path.join(self.folder, "gone.heic"), 100)


class UnreadableBigThumbnailTest(TestCase):
    def setUp(self) -> None:
        self.photo = create_test_photo(owner=create_test_user(), aspect_ratio=None)
        self.big = thumbnail_path("thumbnails_big", self.photo.image_hash, ".webp")
        os.makedirs(os.path.dirname(self.big), exist_ok=True)
        self.addCleanup(os.remove, self.big)
        with open(self.big, "wb") as handle:
            handle.write(b"RIFF\x10\x00\x00\x00WEBPVP8 \x04\x00\x00\x00junk")
        self.thumbnail = Thumbnail.objects.get(photo=self.photo)

    def test_the_aspect_ratio_is_skipped_with_a_warning(self) -> None:
        self.assertTrue(os.path.samefile(self.thumbnail.thumbnail_big.path, self.big))

        with self.assertLogs("api.thumbnails.render", "WARNING") as logs:
            render.calculate_aspect_ratio(self.thumbnail)

        self.assertEqual([record.levelname for record in logs.records], ["WARNING"])

    def test_a_face_scan_of_it_is_a_warning(self) -> None:
        unreadable = PIL.UnidentifiedImageError("cannot identify image file")

        with self.assertLogs(processing_jobs.logger, "WARNING") as logs:
            processing_jobs._record_photo_error(self.photo, unreadable)

        self.assertEqual([record.levelname for record in logs.records], ["WARNING"])

    def test_a_face_service_error_is_reported(self) -> None:
        with self.assertLogs(processing_jobs.logger, "WARNING") as logs:
            try:
                raise requests.HTTPError("500 Server Error")
            except requests.HTTPError as error:
                processing_jobs._record_photo_error(self.photo, error)

        self.assertEqual([record.levelname for record in logs.records], ["ERROR"])

    def test_another_failure_of_a_face_scan_is_an_error(self) -> None:
        with self.assertLogs(processing_jobs.logger, "WARNING") as logs:
            try:
                raise MemoryError
            except MemoryError as error:
                processing_jobs._record_photo_error(self.photo, error)

        self.assertEqual([record.levelname for record in logs.records], ["ERROR"])


class UndecodableTest(SimpleTestCase):
    def _raised(self, error: Exception) -> Exception:
        try:
            raise error
        except type(error) as raised:
            self.assertIsNotNone(raised.__traceback__)
            return raised

    def test_a_failure_outside_pillow_is_not_undecodable(self) -> None:
        for error in (
            requests.HTTPError("500 Server Error"),
            requests.ConnectionError("refused"),
            requests.Timeout("read timed out"),
            TimeoutError("timed out"),
            FileNotFoundError("gone"),
            FileNotFoundError(2, "No such file or directory"),
            ValueError("bad DCT input"),
            KeyError("missing"),
        ):
            with self.subTest(error=type(error).__name__):
                self.assertFalse(undecodable(self._raised(error)))

    def test_a_decode_failure_inside_pillow_is_undecodable(self) -> None:
        jpeg = io.BytesIO()
        PIL.Image.new("RGB", (200, 200), "red").save(jpeg, "JPEG")
        truncated = io.BytesIO(jpeg.getvalue()[:400])

        try:
            PIL.Image.open(truncated).load()
        except OSError as raised:
            self.assertTrue(undecodable(raised))
        else:
            self.fail("Pillow decoded a truncated JPEG")
        self.assertTrue(undecodable(PIL.UnidentifiedImageError("cannot identify")))


class PerceptualHashFailureTest(SimpleTestCase):
    def test_an_unreadable_picture_is_a_warning(self) -> None:
        junk = os.path.join(_folder(self), "junk.jpg")
        with open(junk, "wb") as handle:
            handle.write(b"not a picture")

        with self.assertLogs(perceptual_hash.logger, "WARNING") as logs:
            self.assertIsNone(perceptual_hash.calculate_perceptual_hash(junk))

        self.assertEqual([record.levelname for record in logs.records], ["WARNING"])

    def test_a_full_disk_is_an_error(self) -> None:
        full = OSError(errno.ENOSPC, "No space left on device")
        with (
            mock.patch.object(perceptual_hash.Image, "open", side_effect=full),
            self.assertLogs(perceptual_hash.logger, "WARNING") as logs,
        ):
            self.assertIsNone(perceptual_hash.calculate_perceptual_hash("x.jpg"))

        self.assertEqual([record.levelname for record in logs.records], ["ERROR"])


class WebpSaveDetailTest(SimpleTestCase):
    def test_a_failed_save_names_why_on_its_first_line(self) -> None:
        missing = os.path.join(_folder(self), "no-such-folder", "t.webp")

        with self.assertRaises(pyvips.Error) as raised:
            render._write_webp(pyvips.Image.black(8, 8), missing, Q=80)

        first_line = str(raised.exception).splitlines()[0]
        self.assertIn("VipsForeignSaveWebpFile", first_line)
        self.assertIn("unable to open for write", first_line)
