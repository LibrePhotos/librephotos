from __future__ import annotations

import io
import os
import shutil
import uuid
from datetime import timedelta
from unittest import mock

import PIL.Image
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from api.directory_watcher import drive_watch
from api.directory_watcher.processing_jobs import ocr_image_source
from api.faces import extractor, video_faces
from api.faces.photo_faces import read_face_regions
from api.metadata import photo_reader
from api.metadata.photo_reader import refresh_exposure_times
from api.metadata.reader import MetadataReadError
from api.models import LongRunningJob, PendingMove, Photo, User
from api.models.photo_metadata import PhotoMetadata
from api.models.task_queue import QueuedTask
from api.photos import files, right_drive
from api.photos.files import MoveError, move_photo_files, rename_photo_files
from api.photos.move_sweep import finish_pending_moves
from api.photos.moves import InvalidTargetError, move_photos, plan_move, resolve_target
from api.photos.right_drive import WrongDriveError, on_wrong_drive
from api.photos.zip_downloads import (
    FILES_NOT_FOUND,
    create_download_job,
    only_file,
    zip_photos_task,
)
from api.runtime.drives import DriveIdentity
from api.sharing.copies import ensure_copy
from api.stacks import detection
from api.stacks.burst_rules import BurstDetectionRule, get_default_burst_detection_rules
from api.stacks.detection import _detect_bursts_hard_criteria
from api.tests.infra.any_drive import SeveralDrivesComputer
from api.tests.utils import (
    create_test_file,
    create_test_library_drive,
    create_test_photo,
    create_test_user,
)
from api.thumbnails.render import generate_thumbnail
from api.video import transcode_cache

MINE = DriveIdentity("1A2B3C4D", "FOTOS")
STRANGER = DriveIdentity("99887766", "FOTOS")
ANOTHER_DRIVE_TEXT = (
    "This looks like another drive, not the one with your photos. Plug in the"
    " drive with your photos and try again. If you copied them to a new drive, scan"
    " your photos once."
)
WAITED = "api.metadata.jobs.write_what_waited_for_the_drive"


class KilledError(BaseException):
    pass


class RightDriveCase(TestCase):
    def setUp(self) -> None:
        self.computer = SeveralDrivesComputer(self)
        self.usb = self.computer.usb
        self.fotos = self.computer.on_usb("Fotos")
        self.user = create_test_user(
            scan_directory=self.fotos,
            is_admin=True,
            save_metadata_to_disk=User.SaveMetadata.MEDIA_FILE,
        )
        self.photo = self.add_photo("a.jpg")

    def add_photo(self, name: str, folder: str = "") -> Photo:
        folder = folder or self.fotos
        os.makedirs(folder, exist_ok=True)
        content = io.BytesIO()
        PIL.Image.new("RGB", (32, 32), 90 * Photo.objects.count()).save(content, "JPEG")
        file = create_test_file(
            os.path.join(folder, name), self.user, content.getvalue()
        )
        photo = create_test_photo(owner=self.user, main_file=file)
        photo.files.add(file)
        return photo

    def remember(self) -> None:
        create_test_library_drive(self.user, self.fotos, *MINE)

    def stranger_comes(self) -> None:
        self.computer.identities[self.usb] = STRANGER
        right_drive.forget_drives()

    def mine_comes_back(self) -> None:
        self.computer.identities[self.usb] = MINE
        right_drive.forget_drives()

    def path(self) -> str:
        return os.path.join(self.fotos, "a.jpg")


class OnWrongDriveTest(RightDriveCase):
    def wrong(self) -> bool:
        return on_wrong_drive(self.user.pk, self.path())

    def test_the_remembered_drive_is_right(self) -> None:
        self.remember()

        self.assertFalse(self.wrong())

    def test_another_drive_is_wrong_also_with_a_full_copy(self) -> None:
        self.remember()
        self.stranger_comes()

        self.assertTrue(self.wrong())

    def test_an_unplugged_drive_is_wrong(self) -> None:
        for remembered in (False, True):
            with self.subTest(remembered=remembered):
                if remembered:
                    self.remember()
                self.computer.unplug()
                right_drive.forget_drives()

                self.assertTrue(self.wrong())

                self.computer.plug_in()
                right_drive.forget_drives()
                self.assertFalse(self.wrong())

    def test_without_a_remembered_drive_the_content_decides(self) -> None:
        file = self.photo.main_file
        assert file is not None
        self.assertFalse(self.wrong())

        with open(file.path, "wb") as handle:
            handle.write(b"a picture of someone else")
        os.utime(file.path, (0, 0))
        right_drive.forget_drives()

        self.assertTrue(self.wrong())

    def test_a_network_drive_is_left_alone(self) -> None:
        self.remember()
        self.computer.remote.add(self.usb)
        self.stranger_comes()
        self.computer.asked.clear()

        self.assertFalse(self.wrong())
        self.assertEqual([], self.computer.asked)

    def test_docker_and_the_internal_disk_cost_nothing(self) -> None:
        self.remember()
        self.stranger_comes()
        self.computer.asked.clear()
        at_home = os.path.join(self.computer.in_home("Pictures"), "h.jpg")

        with self.assertNumQueries(0):
            self.assertFalse(on_wrong_drive(self.user.pk, at_home))
            with override_settings(LIBRARY_ON_ANY_DRIVE=False):
                self.assertFalse(self.wrong())

        self.assertEqual([], self.computer.asked)

    def test_a_thousand_photos_are_one_look(self) -> None:
        self.remember()
        self.assertFalse(self.wrong())
        self.computer.asked.clear()

        with mock.patch.object(right_drive, "LOOK_SECONDS", 3600.0):
            with self.assertNumQueries(0):
                for number in range(1000):
                    path = os.path.join(self.fotos, f"{number}.jpg")
                    self.assertFalse(on_wrong_drive(self.user.pk, path))

        self.assertEqual([], self.computer.asked)

    def test_the_content_is_read_again_only_after_a_minute_or_a_change(self) -> None:
        with (
            mock.patch.object(right_drive, "LOOK_SECONDS", 0.0),
            mock.patch.object(
                right_drive.LibraryDrives, "confirmed", return_value=True
            ) as confirmed,
        ):
            for _ in range(10):
                self.assertFalse(self.wrong())
            self.assertEqual(1, confirmed.call_count)
            self.computer.identities[self.usb] = STRANGER
            self.assertFalse(self.wrong())
            self.assertEqual(2, confirmed.call_count)
            with mock.patch.object(right_drive, "CONFIRMED_SECONDS", 0.0):
                self.assertFalse(self.wrong())
            self.assertEqual(3, confirmed.call_count)


class MovesTest(RightDriveCase):
    def setUp(self) -> None:
        super().setUp()
        self.remember()
        self.target = self.computer.on_usb("Fotos", "Oma")

    def test_the_strangers_file_is_neither_moved_nor_renamed(self) -> None:
        self.stranger_comes()

        with self.assertRaises(MoveError):
            move_photo_files(self.photo, self.target, "skip")
        with self.assertRaises(MoveError):
            rename_photo_files(self.photo, "Oma")

        self.assertTrue(os.path.isfile(self.path()))
        self.assertEqual([], os.listdir(self.target))
        self.assertFalse(PendingMove.objects.exists())

        self.mine_comes_back()
        move_photo_files(self.photo, self.target, "skip")
        self.assertEqual(["a.jpg"], os.listdir(self.target))

    def test_nothing_is_moved_onto_the_strangers_drive(self) -> None:
        at_home = self.add_photo("h.jpg", self.computer.in_home("Pictures"))
        self.stranger_comes()
        new = os.path.join(self.fotos, "Neu")

        result = move_photos(plan_move(self.user, new, [at_home]), "skip")

        self.assertEqual((0, 1), (result.moved, result.failed))
        self.assertFalse(os.path.exists(new))
        assert at_home.main_file is not None
        self.assertTrue(os.path.isfile(at_home.main_file.path))

    def test_the_folder_to_move_to_names_the_drive(self) -> None:
        self.stranger_comes()

        with self.assertRaises(InvalidTargetError) as refused:
            resolve_target(self.user, self.target)

        self.assertEqual("another_drive", refused.exception.code)
        self.assertEqual(ANOTHER_DRIVE_TEXT, str(refused.exception))

    def test_the_folder_to_move_to_names_the_drive_that_is_away(self) -> None:
        self.computer.unplug()
        right_drive.forget_drives()

        with self.assertRaises(InvalidTargetError) as refused:
            resolve_target(self.user, self.target)

        self.assertEqual("drive_not_connected", refused.exception.code)
        self.assertEqual(
            "The drive with this folder is not connected. Plug it in and try again.",
            str(refused.exception),
        )

    def test_an_interrupted_move_is_finished_on_the_right_drive_only(self) -> None:
        with mock.patch.object(
            files, "move_without_replacing", side_effect=KilledError
        ):
            with self.assertRaises(KilledError):
                move_photo_files(self.photo, self.target, "skip")
        PendingMove.objects.update(held_until=timezone.now() - timedelta(seconds=1))
        self.stranger_comes()

        self.assertEqual(0, finish_pending_moves())
        self.assertTrue(os.path.isfile(self.path()))
        self.assertEqual([], os.listdir(self.target))

        self.mine_comes_back()
        self.assertEqual(1, finish_pending_moves())
        self.assertFalse(PendingMove.objects.exists())


class PicturesTest(RightDriveCase):
    def setUp(self) -> None:
        super().setUp()
        self.remember()
        os.makedirs(os.path.join(self.computer.data, "protected_media"))
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_no_thumbnail_is_made_of_the_strangers_file(self) -> None:
        self.stranger_comes()

        with self.assertRaises(WrongDriveError):
            generate_thumbnail(self.photo.thumbnail)

        self.mine_comes_back()
        generate_thumbnail(self.photo.thumbnail)

    def test_the_editor_and_the_metadata_do_not_read_the_strangers_file(self) -> None:
        self.stranger_comes()

        for method, path in (
            ("get", "edit/source/"),
            ("get", "metadata/raw/"),
            ("post", "metadata/revert-all/"),
        ):
            with self.subTest(path=path):
                response = getattr(self.client, method)(
                    f"/api/photos/{self.photo.pk}/{path}"
                )

                self.assertEqual(404, response.status_code, response.content)
                (error,) = response.json()["errors"]
                self.assertEqual("another_drive", error["code"])
                self.assertEqual(ANOTHER_DRIVE_TEXT, error["message"])

    @override_settings(SERVE_FRONTEND=True)
    def test_the_strangers_file_is_not_served_as_the_photo(self) -> None:
        self.stranger_comes()

        response = self.client.get(f"/media/photos/{self.photo.image_hash}")

        self.assertEqual(404, response.status_code)
        self.assertEqual("another_drive", response["X-Media-Error"])
        self.assertEqual(ANOTHER_DRIVE_TEXT, response.content.decode())

        self.computer.unplug()
        right_drive.forget_drives()
        response = self.client.get(f"/media/photos/{self.photo.image_hash}")
        self.assertEqual("drive_not_connected", response["X-Media-Error"])

        self.computer.plug_in()
        self.mine_comes_back()
        response = self.client.get(f"/media/photos/{self.photo.image_hash}")
        self.assertEqual(200, response.status_code)

    def test_no_copy_for_others_is_made_of_the_strangers_file(self) -> None:
        self.stranger_comes()

        self.assertIsNone(ensure_copy(self.photo, self.path(), 0, lambda: True))

    def test_a_download_leaves_the_strangers_file_out(self) -> None:
        at_home = self.add_photo("h.jpg", self.computer.in_home("Pictures"))
        self.assertIsNotNone(only_file(self.photo))
        self.stranger_comes()

        self.assertIsNone(only_file(self.photo))
        job = self.download([self.photo, at_home])
        self.assertEqual(
            (1, 2), (job.result["files_included"], job.result["files_total"])
        )
        job = self.download([self.photo])
        self.assertTrue(job.failed)
        self.assertEqual(FILES_NOT_FOUND, job.result["reason"])

    def download(self, photos: list[Photo]) -> LongRunningJob:
        name = f"{uuid.uuid4()}.zip"
        job_id = create_download_job(self.user, photos, name)
        zip_photos_task(self.user, photos, name, job_id)
        return LongRunningJob.objects.get(job_id=job_id)


class ReadersTest(RightDriveCase):
    def setUp(self) -> None:
        super().setUp()
        self.remember()
        big = SimpleUploadedFile("big.webp", b"big")
        self.photo.thumbnail.thumbnail_big.save("big.webp", big)
        self.addCleanup(self.photo.thumbnail.thumbnail_big.delete)

    def test_the_text_is_read_from_the_big_thumbnail(self) -> None:
        self.assertEqual(self.path(), ocr_image_source(self.photo))

        self.stranger_comes()

        big = self.photo.thumbnail.thumbnail_big.path
        self.assertEqual(big, ocr_image_source(self.photo))

    def test_no_faces_are_taken_from_the_strangers_file(self) -> None:
        self.photo.video_length = "20"
        found = [mock.sentinel.face]
        with (
            mock.patch.object(extractor, "extract_from_exif", return_value=found),
            mock.patch.object(video_faces, "_faces_in_frames", return_value=found),
        ):
            self.assertEqual(found, read_face_regions(self.photo, "big.webp", None))
            self.assertEqual(found, video_faces.frame_faces(self.photo))
            self.stranger_comes()
            self.assertIsNone(read_face_regions(self.photo, "big.webp", None))
            self.assertEqual([], video_faces.frame_faces(self.photo))

    def test_no_burst_comes_from_the_tags_of_strangers_files(self) -> None:
        rules = [BurstDetectionRule(get_default_burst_detection_rules()[0])]
        with mock.patch.object(
            detection, "get_metadata", side_effect=MetadataReadError("no tags")
        ) as read:
            self.stranger_comes()
            _detect_bursts_hard_criteria(self.user, rules)
            read.assert_not_called()
            self.mine_comes_back()
            _detect_bursts_hard_criteria(self.user, rules)
            read.assert_called_once()

    def test_the_strangers_video_is_not_converted(self) -> None:
        start = mock.Mock()
        with mock.patch.object(transcode_cache, "is_enabled", return_value=True):
            with mock.patch.object(transcode_cache, "_claim", return_value="part"):
                self.stranger_comes()
                self.assertFalse(transcode_cache.ensure_cached(self.photo, start))
                start.assert_not_called()
                self.mine_comes_back()
                self.assertTrue(transcode_cache.ensure_cached(self.photo, start))

    def test_no_shutter_speed_is_read_from_the_strangers_file(self) -> None:
        PhotoMetadata.objects.get_or_create(photo=self.photo)
        rows = PhotoMetadata.objects.filter(photo=self.photo)
        with mock.patch.object(photo_reader, "get_metadata", return_value=(0.01,)):
            self.stranger_comes()
            self.assertEqual(1, refresh_exposure_times(rows).unreadable)
            self.mine_comes_back()
            self.assertEqual(1, refresh_exposure_times(rows).updated)


class TheDriveIsBackTest(RightDriveCase):
    def setUp(self) -> None:
        super().setUp()
        self.remember()
        self.watch = drive_watch.DriveWatch()
        models = mock.patch.object(
            drive_watch, "missing_models_prerequisites", lambda user: []
        )
        models.start()
        self.addCleanup(models.stop)

        self.watch.look()
        QueuedTask.objects.all().delete()
        LongRunningJob.objects.all().delete()

    def queued(self) -> int:
        return QueuedTask.objects.filter(func=WAITED).count()

    def test_what_waited_is_written_at_once(self) -> None:
        self.computer.unplug()
        self.watch.look()
        self.assertEqual(0, self.queued())

        self.computer.plug_in()
        self.watch.look()

        self.assertEqual(1, self.queued())
        self.watch.look()
        self.assertEqual(1, self.queued())

    def test_also_when_it_came_back_under_another_name(self) -> None:
        self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.assertEqual(1, self.queued())

    def test_not_for_another_drive(self) -> None:
        shutil.copytree(self.usb, os.path.join(self.computer.root, "copy"))
        self.computer.unplug()
        self.watch.look()
        os.rename(os.path.join(self.computer.root, "copy"), self.usb)
        self.computer.identities[self.usb] = STRANGER

        self.watch.look()

        self.assertEqual(0, self.queued())
