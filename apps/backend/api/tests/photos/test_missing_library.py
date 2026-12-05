import os

from django.test import TestCase

from api.photos.missing_library import LibraryProblem, missing_library
from api.tests.infra.any_drive import SeveralDrivesComputer
from api.tests.utils import (
    create_test_file,
    create_test_library_drive,
    create_test_photo,
    create_test_user,
)


class MissingLibraryTest(TestCase):
    def setUp(self) -> None:
        self.computer = SeveralDrivesComputer(self)

    def problem(self, folder: str, for_admin: bool = True) -> LibraryProblem:
        problem = missing_library(create_test_user(scan_directory=folder), for_admin)
        assert problem is not None
        return problem

    def test_nothing_to_say_when_the_folder_is_there(self) -> None:
        user = create_test_user(scan_directory=self.computer.on_usb("Fotos"))

        self.assertIsNone(missing_library(user, True))

    def test_the_person_at_the_computer_is_told_what_to_do(self) -> None:
        gone = os.path.join(self.computer.home, "Fotos")

        self.assertEqual(
            "Choose the folder with your photos first.", self.problem(" ").message
        )
        self.assertIn(gone, self.problem(gone).message)
        self.assertNotIn("dministrator", self.problem(gone).message)

    def test_someone_else_is_sent_to_the_administrator(self) -> None:
        gone = os.path.join(self.computer.home, "Fotos")

        for folder in ("", gone):
            message = self.problem(folder, for_admin=False).message
            self.assertIn("Ask your administrator", message)
            self.assertNotIn(self.computer.home, message)

    def test_a_drive_that_is_not_connected_is_to_be_plugged_in(self) -> None:
        folder = self.computer.on_usb("Fotos")
        self.computer.unplug()

        for for_admin in (True, False):
            self.assertEqual(
                LibraryProblem(
                    "drive_not_connected",
                    "The drive with your photos is not connected. Plug it in and try"
                    " again.",
                ),
                self.problem(folder, for_admin),
            )

    def test_another_drive_at_its_place_is_not_the_drive(self) -> None:
        user = create_test_user(scan_directory=self.computer.on_usb("Fotos"))
        create_test_library_drive(user, user.scan_directory, "99887766")
        away = create_test_file(os.path.join(user.scan_directory, "a.jpg"), user)
        create_test_photo(owner=user, main_file=away).files.add(away)

        for for_admin, way_out in (
            (True, "set the Missing photos limit in the Admin area to 100%"),
            (False, "ask your administrator."),
        ):
            problem = missing_library(user, for_admin)

            assert problem is not None
            self.assertEqual("another_drive", problem.code)
            self.assertIn("looks like another drive", problem.message)
            self.assertIn(way_out, problem.message)

    def test_the_way_out_is_left_out_when_the_folder_is_not_there(self) -> None:
        user = create_test_user(scan_directory=os.path.join(self.computer.usb, "Weg"))
        create_test_library_drive(user, user.scan_directory, "99887766")

        for for_admin in (True, False):
            self.assertEqual(
                LibraryProblem(
                    "another_drive",
                    "This looks like another drive, not the one with your photos."
                    " Plug in the drive with your photos and try again.",
                ),
                missing_library(user, for_admin),
            )
