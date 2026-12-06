import os
import shutil
import time
import uuid
from datetime import timedelta
from unittest import mock

from constance.test import override_config
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from api.albums.auto_albums import delete_missing_photos
from api.directory_watcher.file_handlers import rekey_replaced_file
from api.directory_watcher.scan_jobs import scan_missing_photos
from api.models import File, LongRunningJob, Photo, User
from api.models.staged_deletion import STAGING_LEASE, StagedDeletion
from api.photos import files, indexed_mtimes
from api.photos.files import sweep_staged_deletions
from api.photos.library_drives import LibraryDrives
from api.photos.media_files import calculate_hash
from api.photos.retention import empty_expired_trash, empty_trash_job
from api.runtime.drives import DriveIdentity
from api.tests.infra.any_drive import AnyDriveComputer
from api.tests.utils import (
    ONE_PIXEL_PNG,
    create_test_file,
    create_test_library_drive,
    create_test_photo,
    create_test_user,
)


class DriveAwayCase(TestCase):
    def setUp(self):
        self.computer = AnyDriveComputer(self)
        self.fotos = self.computer.on_usb("Fotos")
        self.user = create_test_user(scan_directory=self.fotos, is_admin=True)
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def add_photo(self, name="a.jpg", folder=None, **fields):
        path = os.path.join(folder or self.fotos, name)
        file = create_test_file(path, self.user, on_disk=True)
        photo = create_test_photo(owner=self.user, main_file=file, **fields)
        photo.files.add(file)
        return photo


class TrashCase(DriveAwayCase):
    def empty_trash(self):
        job_id = uuid.uuid4()
        empty_trash_job(self.user, str(job_id))
        return LongRunningJob.objects.get(job_id=job_id)

    def in_trash(self):
        return Photo.objects.filter(in_trashcan=True, removed=False).count()


class EmptyTrashTest(TrashCase):
    def test_photos_on_the_unplugged_drive_stay_in_the_trash(self):
        self.add_photo("a.jpg", in_trashcan=True, rating=5)
        self.add_photo("b.jpg", in_trashcan=True)
        here = self.add_photo(
            "c.jpg", self.computer.in_home("Pictures"), in_trashcan=True
        )
        path = here.main_file.path
        self.computer.unplug()

        job = self.empty_trash()

        self.assertFalse(job.failed)
        self.assertEqual(1, job.result["deleted"])
        self.assertEqual(2, job.result["drive_away_count"])
        self.assertEqual(2, self.in_trash())
        self.assertFalse(os.path.exists(path))

        self.computer.plug_in()
        with self.captureOnCommitCallbacks(execute=True):
            job = self.empty_trash()

        self.assertEqual(2, job.result["deleted"])
        self.assertEqual([], os.listdir(self.fotos))

    def test_a_backup_at_the_place_of_the_drive_keeps_its_files(self):
        photo = self.add_photo(in_trashcan=True)
        create_test_library_drive(self.user, self.fotos, "1A2B3C4D")
        self.computer.identity = DriveIdentity("99887766")

        job = self.empty_trash()

        self.assertEqual(1, job.result["drive_away_count"])
        self.assertTrue(os.path.exists(photo.main_file.path))

    def test_a_drive_pulled_out_while_the_trash_is_emptied_keeps_the_rest(self):
        self.add_photo("a.jpg", in_trashcan=True)
        self.add_photo("b.jpg", in_trashcan=True)
        real_replace = os.replace

        def pull_out_before_the_second(source, target):
            real_replace(source, target)
            self.computer.unplug()

        with mock.patch("api.photos.files.os.replace", pull_out_before_the_second):
            job = self.empty_trash()

        self.assertEqual(1, job.result["deleted"])
        self.assertEqual(1, job.result["drive_away_count"])
        self.assertEqual(1, self.in_trash())

    def test_a_file_renamed_when_the_drive_is_pulled_out_gets_its_name_back(self):
        photo = self.add_photo("a.jpg", in_trashcan=True)
        raw = create_test_file(
            os.path.join(self.fotos, "a.raw"), self.user, on_disk=True
        )
        photo.files.add(raw)
        paths = {photo.main_file.path, raw.path}
        real_replace = os.replace

        def pull_out_after(source, target):
            real_replace(source, target)
            self.computer.unplug()

        with mock.patch("api.photos.files.os.replace", pull_out_after):
            job = self.empty_trash()
        StagedDeletion.objects.update(staged_at=timezone.now() - STAGING_LEASE * 2)
        sweep_staged_deletions()

        self.assertEqual(1, job.result["drive_away_count"])
        self.assertEqual(2, StagedDeletion.objects.count())

        self.computer.plug_in()
        self.assertEqual(1, sweep_staged_deletions().restored)
        self.assertEqual(paths, {entry.path for entry in os.scandir(self.fotos)})

    def test_a_file_deleted_on_the_connected_drive_does_not_keep_its_photo(self):
        photo = self.add_photo(in_trashcan=True)
        self.add_photo("b.jpg")
        os.remove(photo.main_file.path)

        job = self.empty_trash()

        self.assertEqual(1, job.result["deleted"])
        self.assertEqual(0, self.in_trash())

    def test_delete_permanently_says_how_many_it_kept(self):
        photo = self.add_photo(in_trashcan=True)
        self.computer.unplug()

        chosen = self.client.delete(
            "/api/photosedit/delete/",
            {"image_hashes": [photo.image_hash]},
            format="json",
        )
        everything = self.client.delete(
            "/api/photosedit/delete/", {"select_all": True, "query": {}}, format="json"
        )

        self.assertEqual([photo.image_hash], chosen.data["not_deleted"])
        self.assertEqual(1, chosen.data["drive_away_count"])
        self.assertEqual(
            (0, 1), (everything.data["count"], everything.data["drive_away_count"])
        )
        self.assertEqual(1, self.in_trash())


class UnknownDriveInTheTrashTest(TrashCase):
    def setUp(self):
        super().setUp()
        self.dcim = self.computer.on_usb("Fotos", "100CANON")
        self.photo = self.add_photo("IMG_0001.JPG", self.dcim, in_trashcan=True)
        self.path = self.photo.main_file.path

    def another_camera(self, content=b"the picture of a stranger"):
        self.computer.unplug()
        self.computer.plug_in_another("Fotos/100CANON")
        with open(self.path, "wb") as picture:
            picture.write(content)

    def assertKept(self, job):
        self.assertEqual(
            (0, 0, 1),
            (
                job.result["deleted"],
                job.result["drive_away_count"],
                job.result["unrecognised_count"],
            ),
        )
        self.assertEqual(1, self.in_trash())
        self.assertFalse(StagedDeletion.objects.exists())

    def test_the_picture_of_a_stranger_with_the_same_name_is_kept(self):
        self.another_camera()

        self.assertKept(self.empty_trash())

        with open(self.path, "rb") as picture:
            self.assertEqual(b"the picture of a stranger", picture.read())

    def test_the_daily_clean_up_keeps_it_too(self):
        Photo.objects.update(trashed_at=timezone.now() - timedelta(days=40))
        self.another_camera()

        with override_config(TRASH_RETENTION_DAYS=30):
            self.assertEqual(0, empty_expired_trash())

        self.assertTrue(os.path.exists(self.path))

    def test_delete_permanently_says_that_it_did_not_recognise_the_file(self):
        self.another_camera()

        answer = self.client.delete(
            "/api/photosedit/delete/",
            {"image_hashes": [self.photo.image_hash]},
            format="json",
        )

        self.assertEqual([self.photo.image_hash], answer.data["not_deleted"])
        self.assertEqual(1, answer.data["unrecognised_count"])

    def test_the_file_itself_is_deleted(self):
        with self.captureOnCommitCallbacks(execute=True):
            job = self.empty_trash()

        self.assertEqual(1, job.result["deleted"])
        self.assertEqual([], os.listdir(self.dcim))
        self.assertFalse(StagedDeletion.objects.exists())

    def test_a_file_librephotos_wrote_its_metadata_into_is_deleted(self):
        indexed_mtimes.record(self.path, indexed_mtimes.observe(self.path))
        indexed = indexed_mtimes.as_indexed([self.path])
        with open(self.path, "ab") as picture:
            picture.write(b"rating")
        later = time.time_ns() + 10**10
        os.utime(self.path, ns=(later, later))
        indexed_mtimes.record_own_write(indexed)

        self.assertEqual(1, self.empty_trash().result["deleted"])

    def test_a_file_changed_by_another_program_stays_until_a_scan_read_it(self):
        changed = ONE_PIXEL_PNG + b"changed"
        with open(self.path, "wb") as picture:
            picture.write(changed)
        self.assertKept(self.empty_trash())

        rekey_replaced_file(self.user, self.path, calculate_hash(self.user, self.path))

        self.assertEqual(1, self.empty_trash().result["deleted"])

    def test_a_sidecar_goes_with_its_photo(self):
        sidecar = create_test_file(self.path + ".xmp", self.user, on_disk=True)
        File.objects.filter(pk=sidecar.pk).update(type=File.METADATA_FILE)
        self.photo.files.add(sidecar)
        with open(sidecar.path, "a") as xmp:
            xmp.write("rating")

        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(1, self.empty_trash().result["deleted"])

        self.assertEqual([], os.listdir(self.dcim))

    def test_a_drive_swapped_after_the_file_was_read_keeps_its_picture(self):
        real_mark = files._mark_removed

        def swap_then_mark(*args):
            self.another_camera()
            return real_mark(*args)

        with mock.patch.object(files, "_mark_removed", swap_then_mark):
            self.assertKept(self.empty_trash())

        self.assertTrue(os.path.exists(self.path))

    def test_a_file_that_was_there_a_moment_ago_is_not_taken_as_deleted(self):
        kept = self.add_photo("kept.jpg").main_file.path
        real_mark = files._mark_removed

        def swap_then_mark(*args):
            self.computer.unplug()
            self.computer.plug_in_another("Fotos")
            with open(kept, "wb") as picture:
                picture.write(b"the picture of a stranger")
            return real_mark(*args)

        with mock.patch.object(files, "_mark_removed", swap_then_mark):
            job = self.empty_trash()

        self.assertEqual(1, job.result["drive_away_count"])
        self.assertEqual(1, self.in_trash())

    def test_a_drive_pulled_out_while_the_file_is_read_is_away(self):
        def pulled_out(user, path):
            self.computer.unplug()
            raise OSError("the device is not ready")

        with mock.patch("api.photos.known_photos.calculate_hash", pulled_out):
            job = self.empty_trash()

        self.assertEqual(1, job.result["drive_away_count"])
        self.assertEqual(0, job.result["failed_count"])

    def test_a_remembered_drive_needs_no_reading(self):
        self.computer.identity = DriveIdentity("1A2B3C4D")
        create_test_library_drive(self.user, self.fotos, "1A2B3C4D")
        with open(self.path, "ab") as picture:
            picture.write(b"changed")

        with mock.patch("api.photos.known_photos.calculate_hash") as read:
            job = self.empty_trash()

        read.assert_not_called()
        self.assertEqual(1, job.result["deleted"])

    def test_the_known_photos_are_looked_up_once_for_the_whole_trash(self):
        self.add_photo("kept.jpg")
        for number in range(6):
            photo = self.add_photo(f"{number}.jpg", in_trashcan=True)
            os.remove(photo.main_file.path)

        with (
            mock.patch.object(
                LibraryDrives,
                "_witnesses_in",
                autospec=True,
                side_effect=LibraryDrives._witnesses_in,
            ) as look_up,
            self.captureOnCommitCallbacks(execute=True),
        ):
            job = self.empty_trash()

        self.assertEqual(7, job.result["deleted"])
        self.assertEqual(1, look_up.call_count)

    def test_the_whole_trash_goes_when_it_holds_every_photo_of_the_drive(self):
        for number in range(6):
            self.add_photo(f"{number}.jpg", in_trashcan=True)

        with mock.patch("api.photos.library_drives.WITNESSES", 2):
            job = self.empty_trash()

        self.assertEqual(7, job.result["deleted"])


class StagedOnAnotherDriveTest(TrashCase):
    def test_the_journal_waits_for_the_drive_with_the_renamed_file(self):
        photo = self.add_photo("a.jpg", in_trashcan=True)
        self.add_photo("b.jpg")
        path = photo.main_file.path
        with (
            mock.patch.object(files.os, "remove", side_effect=OSError),
            self.captureOnCommitCallbacks(execute=True),
        ):
            self.assertEqual(1, self.empty_trash().result["deleted"])
        [aside] = StagedDeletion.objects.values_list("staged_path", flat=True)
        StagedDeletion.objects.update(staged_at=timezone.now() - STAGING_LEASE * 2)
        self.computer.unplug()
        self.computer.plug_in_another("Fotos")

        sweep_staged_deletions()
        self.assertEqual(1, StagedDeletion.objects.count())

        shutil.rmtree(self.computer.usb)
        self.computer.plug_in()
        self.assertTrue(os.path.exists(aside))
        self.assertEqual(1, sweep_staged_deletions().deleted)
        self.assertEqual(["b.jpg"], os.listdir(self.fotos))
        self.assertFalse(os.path.exists(path))

    def test_a_file_renamed_before_the_drives_were_swapped_gets_its_name_back(self):
        photo = self.add_photo("a.jpg", in_trashcan=True)
        self.add_photo("b.jpg")
        raw = create_test_file(
            os.path.join(self.fotos, "a.raw"), self.user, on_disk=True
        )
        photo.files.add(raw)
        real_replace = os.replace

        def swap_after(source, target):
            real_replace(source, target)
            if self.computer.plugged_in and os.path.exists(target):
                self.computer.unplug()
                self.computer.plug_in_another("Fotos")

        with mock.patch("api.photos.files.os.replace", swap_after):
            self.assertEqual(1, self.empty_trash().result["drive_away_count"])
        StagedDeletion.objects.update(staged_at=timezone.now() - STAGING_LEASE * 2)
        sweep_staged_deletions()
        self.assertEqual(2, StagedDeletion.objects.count())

        shutil.rmtree(self.computer.usb)
        self.computer.plug_in()
        self.assertEqual(1, sweep_staged_deletions().restored)
        self.assertEqual(["a.jpg", "a.raw", "b.jpg"], sorted(os.listdir(self.fotos)))


class DriveGoneForGoodTest(TrashCase):
    def test_its_photos_go_after_another_folder_and_a_scan_at_100_percent(self):
        self.add_photo("a.jpg", in_trashcan=True)
        self.add_photo("b.jpg")
        self.computer.unplug()
        User.objects.update(scan_directory=self.computer.in_home("Pictures"))
        self.user.refresh_from_db()
        self.assertEqual(1, self.empty_trash().result["drive_away_count"])

        with override_config(SCAN_MISSING_MAX_FRACTION=1.0):
            scan_missing_photos(self.user, uuid.uuid4())
            delete_missing_photos(self.user, uuid.uuid4())

        self.empty_trash()
        self.assertEqual(0, Photo.objects.filter(removed=False).count())


@override_settings(SERVE_FRONTEND=True)
class OriginalsTest(DriveAwayCase):
    def open(self, photo, query=""):
        return self.client.get(f"/media/photos/{photo.image_hash}{query}")

    def assertDriveAway(self, response):
        self.assertEqual(404, response.status_code)
        self.assertEqual("drive_not_connected", response["X-Media-Error"])
        self.assertIn(b"Plug it in", response.content)

    def test_the_original_says_that_its_drive_is_not_connected(self):
        photo = self.add_photo()
        self.computer.unplug()

        self.assertDriveAway(self.open(photo))

    def test_a_video_says_it_also_when_it_would_be_converted(self):
        video = self.add_photo("film.avi", video=True)
        self.computer.unplug()

        self.assertDriveAway(self.open(video))
        self.assertDriveAway(self.open(video, "?transcode=1"))
        self.assertDriveAway(self.client.get(f"/media/video/{video.image_hash}"))

    def test_a_file_deleted_on_the_connected_drive_is_only_not_found(self):
        photo = self.add_photo()
        self.add_photo("b.jpg")
        os.remove(photo.main_file.path)

        response = self.open(photo)

        self.assertEqual(404, response.status_code)
        self.assertNotIn("X-Media-Error", response)

    def test_the_editor_says_it(self):
        photo = self.add_photo()
        self.computer.unplug()

        response = self.client.get(f"/api/photos/{photo.pk}/edit/source/")

        self.assertEqual(404, response.status_code)
        self.assertEqual("drive_not_connected", response.data["errors"][0]["code"])

    def test_with_photos_set_by_hand_the_missing_library_folder_says_it(self):
        photo = self.add_photo()
        self.computer.unplug()

        with override_settings(LIBRARY_ON_ANY_DRIVE=False):
            self.assertDriveAway(self.open(photo))


class PagesWithoutTheDriveTest(DriveAwayCase):
    def test_the_storage_card_answers_when_the_folder_of_photos_is_gone(self):
        gone = self.computer.on_usb("Library")
        with override_settings(LIBRARY_ON_ANY_DRIVE=False, DATA_ROOT=gone):
            shutil.rmtree(gone)
            response = self.client.get("/api/storagestats/")

        self.assertEqual(200, response.status_code)

    def test_the_folders_page_lists_the_folder_of_the_unplugged_drive(self):
        pictures = self.computer.in_home("Pictures")
        self.user.library_folders.create(path=pictures)
        self.add_photo()
        self.add_photo("b.jpg", pictures)
        self.computer.unplug()

        response = self.client.get("/api/folders/subfolders/")

        self.assertEqual(
            [self.fotos, pictures],
            [entry["path"] for entry in response.data["results"]],
        )
