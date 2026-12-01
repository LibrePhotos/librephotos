import os
import tempfile

from django.test import TestCase, override_settings
from rest_framework.exceptions import ValidationError

from api.accounts.directories import normalize_library_folder, normalize_scan_directory
from api.directory_watcher.scan_jobs import _discover_scan_paths
from api.photos.paths import excluded_folders, library_roots, nextcloud_media_root
from api.tests.utils import create_test_user
from nextcloud.directory_watcher import user_media_root


def link(target, path, test):
    try:
        os.symlink(target, path, target_is_directory=True)
    except OSError as error:
        if os.name != "nt":
            test.skipTest(f"no symbolic links here: {error}")
        import _winapi

        _winapi.CreateJunction(target, path)


def write(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(b"\xff\xd8\xff\xe0")
    return path


class NextcloudDownloadsOutOfLibrariesTest(TestCase):
    def setUp(self):
        data_root = tempfile.TemporaryDirectory()
        self.addCleanup(data_root.cleanup)
        self.data_root = data_root.name
        settings = override_settings(DATA_ROOT=self.data_root)
        settings.enable()
        self.addCleanup(settings.disable)
        self.cloud_user = create_test_user(
            nextcloud_server_address="https://cloud.example",
            nextcloud_scan_directory="/Photos",
        )
        self.download = write(
            os.path.join(user_media_root(self.cloud_user), "Photos", "one.jpg")
        )

    def walk(self, user):
        found, _ = _discover_scan_paths(library_roots(user), [], excluded_folders(user))
        return found

    def test_a_scan_of_the_data_root_leaves_the_downloads_alone(self):
        own = write(os.path.join(self.data_root, "2024", "own.jpg"))
        admin = create_test_user(is_admin=True)
        admin.scan_directory = normalize_scan_directory(self.data_root, admin)
        admin.save(update_fields=["scan_directory"])

        found = self.walk(admin)

        self.assertIn(own, found)
        self.assertNotIn(self.download, found)

    def test_a_scan_directory_in_the_downloads_is_refused(self):
        for path in (nextcloud_media_root(), user_media_root(self.cloud_user)):
            with self.subTest(path=path):
                with self.assertRaises(ValidationError):
                    normalize_scan_directory(path, create_test_user())

    def test_a_library_folder_in_the_downloads_is_refused(self):
        main = os.path.join(self.data_root, "owner")
        os.makedirs(main)
        owner = create_test_user(scan_directory=main)
        with self.assertRaises(ValidationError) as raised:
            normalize_library_folder(user_media_root(self.cloud_user), owner)
        self.assertIn("path", raised.exception.detail)

    def test_a_root_already_in_the_downloads_is_still_walked(self):
        legacy = create_test_user()
        legacy.scan_directory = user_media_root(self.cloud_user)
        legacy.save(update_fields=["scan_directory"])

        self.assertIn(self.download, self.walk(legacy))

    def test_a_root_stored_above_the_users_folders_walks_none_of_them(self):
        legacy = create_test_user()
        legacy.scan_directory = nextcloud_media_root()
        legacy.save(update_fields=["scan_directory"])

        self.assertNotIn(self.download, self.walk(legacy))

    def test_a_link_into_the_downloads_is_not_followed(self):
        main = os.path.join(self.data_root, "main")
        os.makedirs(main)
        own = write(os.path.join(main, "own.jpg"))
        link(nextcloud_media_root(), os.path.join(main, "linked"), self)
        user = create_test_user(scan_directory=main)

        found = self.walk(user)

        self.assertIn(own, found)
        self.assertEqual([path for path in found if "one.jpg" in path], [])

    def test_a_link_into_a_left_out_folder_is_not_followed(self):
        main = os.path.join(self.data_root, "library")
        kept_out = os.path.join(main, "private")
        write(os.path.join(kept_out, "secret.jpg"))
        link(kept_out, os.path.join(main, "alias"), self)
        user = create_test_user(scan_directory=main, excluded_folders=[kept_out])

        self.assertEqual(self.walk(user), [])
