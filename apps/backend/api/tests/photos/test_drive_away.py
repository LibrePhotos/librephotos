import os
import shutil
import uuid
from unittest import mock

from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import LongRunningJob, Photo
from api.models.staged_deletion import STAGING_LEASE, StagedDeletion
from api.photos.files import sweep_staged_deletions
from api.photos.retention import empty_trash_job
from api.runtime.drives import DriveIdentity
from api.tests.infra.any_drive import AnyDriveComputer
from api.tests.utils import (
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


class EmptyTrashTest(DriveAwayCase):
    def empty_trash(self):
        job_id = uuid.uuid4()
        empty_trash_job(self.user, str(job_id))
        return LongRunningJob.objects.get(job_id=job_id)

    def in_trash(self):
        return Photo.objects.filter(in_trashcan=True, removed=False).count()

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
