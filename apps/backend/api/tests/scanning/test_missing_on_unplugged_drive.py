import os
import uuid

from constance.test import override_config
from django.test import TestCase, override_settings

from api.albums.auto_albums import delete_missing_photos
from api.directory_watcher.removed_paths import plan_removal
from api.directory_watcher.scan_jobs import scan_missing_photos
from api.models import LongRunningJob, Photo
from api.tests.infra.any_drive import AnyDriveComputer
from api.tests.utils import create_test_file, create_test_photo, create_test_user

MANY = 120


class MissingOnAnUnpluggedDriveTest(TestCase):
    def setUp(self):
        self.computer = AnyDriveComputer(self)
        self.fotos = self.computer.on_usb("Fotos")
        self.pictures = self.computer.in_home("Pictures")
        self.user = create_test_user(scan_directory=self.fotos)

    def add_photos(self, folder, count):
        photos = []
        for number in range(count):
            path = os.path.join(folder, f"{number:03}.jpg")
            file = create_test_file(path, self.user, on_disk=True)
            photo = create_test_photo(owner=self.user, main_file=file, rating=5)
            photo.files.add(file)
            photos.append(photo)
        return photos

    def choose(self, folder):
        self.user.scan_directory = folder
        self.user.save(update_fields=["scan_directory"])

    def run_job(self, job):
        job_id = uuid.uuid4()
        job(self.user, job_id)
        return LongRunningJob.objects.get(job_id=job_id)

    def missing(self):
        return Photo.objects.owned_by(self.user).missing().count()

    def test_photos_of_the_folder_before_survive_the_drive_being_unplugged(self):
        self.add_photos(self.fotos, 8)
        self.choose(self.pictures)
        self.add_photos(self.pictures, 3)
        self.run_job(scan_missing_photos)
        self.computer.unplug()

        check = self.run_job(scan_missing_photos)

        self.assertFalse(check.failed)
        self.assertEqual(0, self.missing())
        self.assertEqual(
            [f"{self.computer.usb} is not connected; nothing was marked missing there"],
            check.result["errors"],
        )
        self.run_job(delete_missing_photos)
        self.assertEqual(11, Photo.objects.filter(rating=5).count())

    def test_most_of_the_library_on_the_unplugged_drive_does_not_fail_the_check(self):
        self.add_photos(self.fotos, MANY)
        self.choose(self.pictures)
        kept, gone, _ = self.add_photos(self.pictures, 3)
        os.remove(gone.main_file.path)
        self.computer.unplug()

        check = self.run_job(scan_missing_photos)

        self.assertFalse(check.failed)
        self.assertEqual(
            [gone.pk],
            list(
                Photo.objects.owned_by(self.user).missing().values_list("pk", flat=True)
            ),
        )

    def test_photos_marked_missing_before_are_not_removed_while_it_is_unplugged(self):
        photos = self.add_photos(self.fotos, 5)
        self.choose(self.pictures)
        for photo in photos[:4]:
            os.rename(photo.main_file.path, photo.main_file.path + ".away")
        self.run_job(scan_missing_photos)
        self.assertEqual(4, self.missing())
        self.computer.unplug()

        removal = self.run_job(delete_missing_photos)

        self.assertEqual(5, Photo.objects.filter(rating=5).count())
        self.assertEqual(
            [f"{self.computer.usb} is not connected; nothing was removed there"],
            removal.result["errors"],
        )

    def test_files_deleted_from_a_connected_drive_are_still_marked_and_removed(self):
        photos = self.add_photos(self.fotos, 4)
        self.choose(self.pictures)
        os.remove(photos[0].main_file.path)

        self.run_job(scan_missing_photos)
        self.assertEqual(1, self.missing())
        self.run_job(delete_missing_photos)

        self.assertFalse(Photo.objects.filter(pk=photos[0].pk).exists())
        self.assertEqual(3, Photo.objects.filter(rating=5).count())

    @override_config(SCAN_MISSING_MAX_FRACTION=1.0)
    def test_the_limit_at_100_percent_lets_a_drive_that_is_gone_for_good_go(self):
        self.add_photos(self.fotos, 4)
        self.choose(self.pictures)
        self.computer.unplug()

        self.run_job(scan_missing_photos)
        self.run_job(delete_missing_photos)

        self.assertEqual(0, Photo.objects.owned_by(self.user).count())

    def test_removed_paths_on_the_unplugged_drive_change_nothing(self):
        photos = self.add_photos(self.fotos, 2)
        self.computer.unplug()

        removal = plan_removal(self.user, [photos[0].main_file.path])

        self.assertEqual({}, removal.gone)
        self.assertIsNotNone(removal.problem)

    def test_docker_and_photos_go_by_the_mounts_as_before(self):
        self.add_photos(self.fotos, 2)
        self.choose(self.pictures)
        self.add_photos(self.pictures, 1)
        self.computer.unplug()

        with override_settings(LIBRARY_ON_ANY_DRIVE=False):
            self.run_job(scan_missing_photos)

        self.assertEqual(2, self.missing())
