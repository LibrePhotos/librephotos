import os
import shutil
import tempfile
from unittest import TestCase, mock

from api.runtime.user_folders import hidden_in_home, user_folders, xdg_locations


class UserFoldersTest(TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.home)

    def folders(self, locations):
        with mock.patch("api.runtime.user_folders._locations", return_value=locations):
            return [(folder.kind, folder.path) for folder in user_folders(self.home)]

    def made(self, *parts):
        path = os.path.join(self.home, *parts)
        os.makedirs(path)
        return path

    def test_a_folder_is_found_where_the_system_says_it_is(self):
        pictures = self.made("OneDrive", "Bilder")
        self.made("Pictures")

        self.assertEqual(self.folders({"pictures": pictures}), [("pictures", pictures)])

    def test_a_folder_the_system_does_not_place_has_its_english_name(self):
        desktop = self.made("Desktop")

        self.assertEqual(self.folders({}), [("desktop", desktop)])

    def test_a_place_that_is_the_home_folder_or_gone_is_left_out(self):
        documents = self.made("Dokumente")

        self.assertEqual(
            self.folders(
                {
                    "pictures": self.home,
                    "desktop": os.path.join(self.home, "weg"),
                    "documents": documents,
                    "downloads": documents,
                }
            ),
            [("documents", documents)],
        )

    def test_the_folders_of_a_linux_desktop_are_read_from_its_settings(self):
        settings = (
            '# a comment\nXDG_PICTURES_DIR="$HOME/Bilder"\n'
            'XDG_DOWNLOAD_DIR="/data/Downloads"\nXDG_MUSIC_DIR="$HOME/Musik"\n'
        )

        self.assertEqual(
            xdg_locations(settings, "/home/heinz"),
            {"pictures": "/home/heinz/Bilder", "downloads": "/data/Downloads"},
        )

    def test_the_folder_of_the_programs_is_hidden(self):
        for platform, hidden in (
            ("win32", [os.path.join(self.home, "AppData")]),
            ("darwin", [os.path.join(self.home, "Library")]),
            ("linux", []),
        ):
            with mock.patch("sys.platform", platform):
                self.assertEqual(hidden_in_home(self.home), hidden)
