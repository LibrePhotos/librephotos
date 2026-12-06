import os
import time
import uuid
from datetime import timedelta
from unittest import mock

from constance.test import override_config
from django.test import TestCase, override_settings
from django.utils import timezone

from api.directory_watcher.content_check import check_file_contents
from api.directory_watcher.scan_jobs import scan_missing_photos, scan_photos
from api.models import File, LibraryDrive, LongRunningJob, Photo
from api.photos import files, known_photos
from api.photos.missing_library import missing_library
from api.photos.right_drive import forget_drives, on_wrong_drive
from api.runtime.drives import DriveIdentity
from api.tests.infra.any_drive import AnyDriveComputer
from api.tests.scanning import test_scan_after_library_change as library_change
from api.tests.scanning.test_sidecar_association_on_scan import create_unique_png
from api.tests.utils import (
    create_test_file,
    create_test_library_drive,
    create_test_photo,
    create_test_user,
)

MINE = DriveIdentity("1A2B3C4D", "FOTOS")
OTHER = DriveIdentity("99887766", "STICK")


class AnotherDriveScanCase(TestCase):
    remembered: DriveIdentity | None = None
    other: DriveIdentity | None = None

    def setUp(self) -> None:
        self.computer = AnyDriveComputer(self)
        self.computer.identity = self.remembered
        self.card = self.computer.on_usb("Fotos", "100CANON")
        self.fotos = self.computer.on_usb("Fotos")
        self.user = create_test_user(scan_directory=self.fotos)
        if self.remembered is not None:
            create_test_library_drive(
                self.user, self.fotos, self.remembered.volume, self.remembered.label
            )
        self.mine = [self.add_photo(f"IMG_{number:04}.png") for number in range(1, 6)]
        self.hashes = self.known_hashes()

    def add_photo(self, name: str) -> Photo:
        path = os.path.join(self.card, name)
        file = create_test_file(path, self.user, on_disk=True)
        photo = create_test_photo(owner=self.user, main_file=file, rating=5)
        photo.files.add(file)
        return photo

    def known_hashes(self) -> dict[str, str]:
        return dict(File.objects.values_list("path", "hash"))

    def write(self, name: str, number: int, folder: str = "") -> str:
        path = os.path.join(folder or self.card, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as picture:
            picture.write(create_unique_png(number))
        taken = time.time() - 10**7
        os.utime(path, (taken, taken))
        return path

    def another_drive(self, *names: str) -> None:
        self.computer.unplug()
        self.computer.plug_in_another("Fotos/100CANON")
        self.computer.identity = self.other
        for number, name in enumerate(names, start=100):
            self.write(name, number)

    def scan(self, **options: object) -> LongRunningJob:
        with library_change.ScanAfterLibraryChangeTest.scan_environment(self) as queue:
            job_id = str(uuid.uuid4())
            scan_photos(self.user, False, job_id, **options)
            queue.drain()
        return LongRunningJob.objects.get(job_id=job_id)

    def assert_untouched(self) -> None:
        self.assertEqual(self.hashes, self.known_hashes())
        self.assertEqual(5, Photo.objects.filter(rating=5).count())
        self.assertEqual(5, Photo.objects.count())

    def notice(self, outcome: str = "scanned") -> str:
        return (
            f"{self.fotos} looks like another drive, not the one with your photos;"
            f" nothing was {outcome} there. Plug in the drive with your photos and"
            " scan again."
        )


class UnreadDriveScanTest(AnotherDriveScanCase):
    def test_nothing_of_another_drive_is_imported(self) -> None:
        self.another_drive("fremd.png")

        job = self.scan()

        self.assert_untouched()
        self.assertEqual([self.notice()], job.result["errors"])
        self.assertFalse(job.failed)

    def test_no_photo_takes_over_a_file_with_the_same_name(self) -> None:
        self.another_drive("IMG_0001.png", "IMG_0002.png", "fremd.png")

        self.scan()

        self.assert_untouched()

    def test_the_missing_check_leaves_its_folder_out_too(self) -> None:
        self.another_drive("IMG_0001.png")

        job_id = uuid.uuid4()
        scan_missing_photos(self.user, job_id)

        self.assertEqual(0, Photo.objects.missing().count())
        self.assertEqual(
            [self.notice("marked missing")],
            LongRunningJob.objects.get(job_id=job_id).result["errors"],
        )

    def test_the_photo_drive_is_scanned(self) -> None:
        self.write("neu.png", 1)
        os.remove(self.mine[0].main_file.path)

        job = self.scan()

        self.assertEqual(6, Photo.objects.count())
        self.assertNotIn(self.notice(), job.result["errors"])

    def test_it_is_scanned_when_another_program_changed_every_photo(self) -> None:
        Photo.objects.update(added_on=timezone.now() - timedelta(days=2))
        for photo in self.mine:
            with open(photo.main_file.path, "ab") as picture:
                picture.write(b"new metadata")
        self.write("neu.png", 1)

        self.scan()

        self.assertEqual(6, Photo.objects.count())

    def test_a_library_from_before_is_remembered_by_its_first_scan(self) -> None:
        self.computer.identity = MINE

        self.scan()

        self.assertEqual(MINE.volume, LibraryDrive.objects.get().volume)

    def test_a_deleted_photo_puts_that_off_by_one_check(self) -> None:
        self.computer.identity = MINE
        os.remove(self.mine[0].main_file.path)

        self.scan()
        self.assertEqual("", LibraryDrive.objects.get().volume)
        for _ in range(2):
            scan_missing_photos(self.user, uuid.uuid4())

        self.assertEqual(1, Photo.objects.missing().count())
        self.assertEqual(MINE.volume, LibraryDrive.objects.get().volume)

    def test_files_that_cannot_be_read_do_not_stand_in_the_way(self) -> None:
        broken = {photo.main_file.path for photo in self.mine[:3]}
        real_hash = known_photos.calculate_hash

        def read(user, path):
            if path in broken:
                raise OSError("bad sector")
            return real_hash(user, path)

        for path in broken:
            os.truncate(path, 1)
        with mock.patch.object(known_photos, "calculate_hash", read):
            self.assertIsNone(missing_library(self.user, True))

    def test_a_file_that_cannot_be_asked_for_is_not_a_deleted_one(self) -> None:
        self.computer.identity = MINE
        broken = self.mine[0].main_file.path
        real_look = files.on_disk

        with mock.patch.object(
            files, "on_disk", lambda path: None if path == broken else real_look(path)
        ):
            scan_missing_photos(self.user, uuid.uuid4())

        self.assertEqual(MINE.volume, LibraryDrive.objects.get().volume)

    def test_another_library_folder_is_scanned_meanwhile(self) -> None:
        pictures = self.computer.in_home("Pictures")
        self.user.library_folders.create(path=pictures)
        self.write("daheim.png", 1, pictures)
        self.another_drive("fremd.png")

        job = self.scan()

        self.assertEqual(
            {os.path.join(pictures, "daheim.png")},
            set(self.known_hashes()) - set(self.hashes),
        )
        self.assertNotIn(LongRunningJob.LIBRARY_SCAN, job.result)

    def test_a_scan_of_chosen_files_or_of_a_folder_reads_nothing_there(self) -> None:
        self.another_drive("IMG_0001.png", "fremd.png")
        chosen = [os.path.join(self.card, "IMG_0001.png"), self.card]

        for options in (
            {"scan_files": chosen, "force_files": True},
            {"scan_directory": self.card},
        ):
            job = self.scan(**options)
            self.assertEqual([self.notice()], job.result["errors"])

        self.assert_untouched()

    def test_the_check_of_the_files_contents_changes_nothing(self) -> None:
        self.another_drive("IMG_0001.png")

        result = check_file_contents(self.user)

        self.assert_untouched()
        self.assertEqual([], result.changed)
        self.assertEqual(5, result.totals["missing"])

    def test_a_scan_is_refused_at_once_with_the_drive_to_plug_in(self) -> None:
        self.assertIsNone(missing_library(self.user, True))
        self.another_drive("IMG_0001.png")

        problem = missing_library(self.user, True)

        assert problem is not None
        self.assertEqual("another_drive", problem.code)

    def test_the_limit_at_100_percent_scans_it(self) -> None:
        self.another_drive("fremd.png")

        with override_config(SCAN_MISSING_MAX_FRACTION=1.0):
            self.scan()

        self.assertEqual(6, Photo.objects.count())

    def test_docker_and_photos_scan_what_is_there(self) -> None:
        self.another_drive("fremd.png")

        with override_settings(LIBRARY_ON_ANY_DRIVE=False):
            self.scan()

        self.assertEqual(6, Photo.objects.count())


class RememberedDriveScanTest(AnotherDriveScanCase):
    remembered = MINE
    other = OTHER

    def copy_to_another_drive(self) -> None:
        copies = {}
        for photo in self.mine:
            with open(photo.main_file.path, "rb") as picture:
                copies[photo.main_file.path] = picture.read()
        self.another_drive("neu.png")
        for path, content in copies.items():
            with open(path, "wb") as picture:
                picture.write(content)

    def test_nothing_of_another_drive_is_imported(self) -> None:
        self.another_drive("IMG_0001.png", "fremd.png")

        self.assertEqual([self.notice()], self.scan().result["errors"])

        self.assert_untouched()

    def test_a_copy_without_all_photos_is_left_out(self) -> None:
        self.copy_to_another_drive()
        os.remove(self.mine[0].main_file.path)

        self.scan()

        self.assert_untouched()
        self.assertEqual(MINE.volume, LibraryDrive.objects.get().volume)

    def test_a_new_drive_with_all_photos_is_scanned_and_remembered(self) -> None:
        self.copy_to_another_drive()
        forget_drives()
        path = self.mine[0].main_file.path
        self.assertTrue(on_wrong_drive(self.user.pk, path))
        self.assertIsNone(missing_library(self.user, True))

        self.scan()

        forget_drives()
        self.assertFalse(on_wrong_drive(self.user.pk, path))
        self.assertEqual(6, Photo.objects.count())
        self.assertEqual(OTHER.volume, LibraryDrive.objects.get().volume)

    def test_all_the_names_with_other_pictures_are_not_a_copy(self) -> None:
        self.another_drive(*(f"IMG_{number:04}.png" for number in range(1, 6)))

        self.scan()
        scan_missing_photos(self.user, uuid.uuid4())

        self.assert_untouched()
        self.assertEqual(MINE.volume, LibraryDrive.objects.get().volume)

    def test_a_drive_plugged_in_during_the_scan_is_not_read(self) -> None:
        self.write("neu.png", 1)
        self.write("IMG_0001.png", 2)

        with library_change.ScanAfterLibraryChangeTest.scan_environment(self) as queue:
            job_id = str(uuid.uuid4())
            scan_photos(self.user, False, job_id)
            self.another_drive("IMG_0001.png", "neu.png")
            queue.drain()

        self.assert_untouched()
        job = LongRunningJob.objects.get(job_id=job_id)
        self.assertIn("another drive took the place", job.result["errors"][0])


class FirstScanTest(AnotherDriveScanCase):
    def test_the_drive_is_remembered_before_the_first_photo(self) -> None:
        Photo.objects.all().delete()
        self.computer.identity = MINE

        with mock.patch(
            "api.directory_watcher.scan_jobs._discover_scan_paths",
            side_effect=OSError("pulled out"),
        ):
            self.scan()

        self.assertEqual(MINE.volume, LibraryDrive.objects.get().volume)
