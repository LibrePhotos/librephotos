import datetime
import importlib
import io
import os
import shutil
import tempfile
import uuid
from contextlib import redirect_stdout
from unittest import mock, skipUnless

from django.conf import settings
from django.db import connection, connections
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.loader import MigrationLoader
from django.db.utils import load_backend
from django.test import SimpleTestCase, TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from api.models import File, FileCopy, LibraryFolder, NextcloudFolder, Photo, User
from api.models.user import get_deleted_user

from ..utils import create_test_file, create_test_photo, create_test_user

migration = importlib.import_module("api.migrations.0271_nextcloud_folder")


class FoldersInUseTest(TestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        after = ("api", "0271_nextcloud_folder")
        cls.state_apps = MigrationLoader(connection).project_state(after).apps

    def setUp(self):
        data_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, data_root, ignore_errors=True)
        settings_override = override_settings(DATA_ROOT=data_root)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        self.now = timezone.now() - datetime.timedelta(days=100)

    def later(self):
        self.now += datetime.timedelta(days=1)
        return self.now

    def account(self, username, **kwargs):
        kwargs.setdefault("nextcloud_server_address", "https://cloud.example.com")
        kwargs.setdefault("date_joined", self.later())
        return create_test_user(username=username, **kwargs)

    def admin(self, username="admin", **kwargs):
        kwargs.setdefault("scan_directory", settings.DATA_ROOT)
        kwargs.setdefault("nextcloud_server_address", "")
        return self.account(username, **kwargs)

    def path(self, folder, name):
        return os.path.join(
            settings.DATA_ROOT, "nextcloud_media", folder, "Photos", name
        )

    def download(self, folder, name, *owners):
        path = self.path(folder, name)
        file = create_test_file(path, owners[0])
        return [self.photo(owner, file) for owner in owners]

    def photo(self, owner, file):
        return create_test_photo(owner=owner, main_file=file, added_on=self.later())

    def copy(self, folder, photo):
        path = self.path(folder, f"copy of {photo.pk}.jpg")
        FileCopy.objects.create(path=path, file=photo.main_file)

    def in_the_library(self, owner):
        path = os.path.join(settings.DATA_ROOT, "library", f"{owner.pk}.jpg")
        return self.photo(owner, create_test_file(path, owner))

    def rename(self, user, name):
        User.objects.filter(pk=user.pk).update(username=name)

    def assert_folders(self, expected):
        migration.keep_the_folders_in_use(self.state_apps, None)
        rows = NextcloudFolder.objects.exclude(user=None)
        self.assertEqual(
            {user.pk: name for user, name in expected.items()},
            dict(rows.values_list("user_id", "name")),
        )

    def test_a_folder_an_admin_scanned_stays_with_its_account(self):
        admin = self.admin()
        anna = self.account("anna")
        self.download("anna", "both.jpg", anna, admin)
        self.download("anna", "only-the-admin.jpg", admin)

        self.assert_folders({anna: "anna"})

    def test_a_file_whose_photo_the_account_deleted_changes_nothing(self):
        admin = self.admin()
        anna = self.account("anna")
        (photo, _) = self.download("anna", "a.jpg", anna, admin)
        photo.delete()
        admin.delete()

        self.assert_folders({anna: "anna"})

    def test_a_folder_the_admin_used_before_stays_with_nobody(self):
        boss = self.admin("anna")
        self.download("anna", "a.jpg", boss)
        self.rename(boss, "boss")
        second = self.account("anna")
        self.download("anna", "b.jpg", second, boss)

        self.assert_folders({})

    def test_a_folder_the_admin_used_before_a_renamed_account(self):
        second = self.account("bob", nextcloud_server_address="")
        boss = self.admin("anna")
        self.download("anna", "a.jpg", boss, second)
        self.rename(boss, "boss")
        self.rename(second, "anna")
        self.download("anna", "b.jpg", second)

        self.assert_folders({})

    def test_an_admin_with_a_nextcloud_who_was_first_with_a_file(self):
        admin = self.account("admin", scan_directory=settings.DATA_ROOT)
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna)
        self.download("anna", "b.jpg", admin, anna)

        self.assert_folders({})

    def test_a_folder_an_account_only_scanned_is_not_kept_for_it(self):
        admin = self.account("admin")
        anna = self.account("anna")
        self.download("anna", "a.jpg", admin, anna)

        self.assert_folders({})

    def test_copies_of_the_admins_library_count_as_used_before(self):
        boss = self.admin("anna")
        self.copy("anna", self.in_the_library(boss))
        self.rename(boss, "boss")
        second = self.account("anna")
        self.download("anna", "b.jpg", second)

        self.assert_folders({})

    def test_an_admins_photo_deleted_since_tells_nothing(self):
        admin = self.admin()
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna)
        (photo, _) = self.download("anna", "b.jpg", admin, anna)
        self.assert_folders({anna: "anna"})

        NextcloudFolder.objects.all().delete()
        photo.delete()
        self.assert_folders({})

    def test_an_admin_with_another_folder_since_who_was_first_with_a_file(self):
        admin = self.admin()
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna)
        self.download("anna", "b.jpg", admin, anna)
        User.objects.filter(pk=admin.pk).update(scan_directory="/elsewhere")

        self.assert_folders({})

    def test_a_library_folder_counts_as_scanned_too(self):
        admin = self.admin(scan_directory="")
        LibraryFolder.objects.create(owner=admin, path=settings.DATA_ROOT)
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna)
        self.download("anna", "b.jpg", admin)

        self.assert_folders({anna: "anna"})

    def test_a_deleted_admin_who_scanned_it_changes_nothing(self):
        admin = self.admin()
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna, admin)
        admin.delete()

        self.assert_folders({anna: "anna"})

    def test_files_that_are_all_missing_keep_the_folder(self):
        anna = self.account("anna", nextcloud_server_address="")
        (photo,) = self.download("anna", "a.jpg", anna)
        File.objects.update(missing=True)
        photo.files.clear()

        self.assert_folders({anna: "anna"})

    def test_an_account_renamed_since_its_last_scan_keeps_its_folder(self):
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna)
        self.rename(anna, "annette")
        self.account("anna")

        self.assert_folders({anna: "anna"})

    def test_a_renamed_account_keeps_a_folder_an_admin_scanned(self):
        admin = self.admin()
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna, admin)
        self.download("anna", "b.jpg", admin)
        self.rename(anna, "annette")

        self.assert_folders({anna: "anna"})

    def test_an_account_that_scanned_after_its_rename_keeps_the_new_folder(self):
        anna = self.account("anna")
        (photo,) = self.download("anna", "a.jpg", anna)
        self.rename(anna, "annette")
        self.copy("annette", photo)

        self.assert_folders({anna: "annette"})

    def test_a_folder_two_accounts_of_one_name_used_goes_to_neither(self):
        first = self.account("anna")
        self.download("anna", "a.jpg", first)
        self.rename(first, "annette")
        second = self.account("anna")
        self.download("anna", "b.jpg", second)

        self.assert_folders({})

    def test_the_folder_of_a_deleted_account_stays_with_nobody(self):
        first = self.account("anna")
        self.download("anna", "a.jpg", first)
        first.delete()
        second = self.account("anna")
        self.assert_folders({})

        self.download("anna", "b.jpg", second)
        self.assert_folders({})

    def test_an_account_that_never_scanned_chooses_later(self):
        self.account("anna")

        self.assert_folders({})

    def test_an_admin_never_gets_a_folder_their_library_holds(self):
        admin = self.admin()
        self.download("gone", "a.jpg", admin)

        self.assert_folders({})

    def test_the_only_account_that_scans_its_data_folder_and_was_renamed(self):
        anna = self.scanning_admin("anna")
        self.download("anna", "a.jpg", anna)
        self.rename(anna, "annette")
        self.assert_folders({anna: "anna"})

        NextcloudFolder.objects.all().delete()
        self.download("bob", "b.jpg", self.account("bob"))
        self.assert_folders({User.objects.get(username="bob"): "bob"})

    def scanning_admin(self, username):
        return self.admin(
            username, nextcloud_server_address="https://cloud.example.com"
        )

    def test_a_first_download_only_a_renamed_admin_imported_so_far(self):
        admin = self.scanning_admin("anna")
        bob = self.account("bob")
        self.download("bob", "b.jpg", admin)
        self.rename(admin, "anna.smith")
        self.assert_folders({})

        self.rename(bob, "robert")
        self.assert_folders({})

    def test_a_first_download_only_an_admin_without_a_folder_imported_so_far(self):
        admin = self.scanning_admin("anna")
        bob = self.account("bob")
        self.download("bob", "b.jpg", admin)
        self.assert_folders({})

        User.objects.filter(pk=bob.pk).update(nextcloud_server_address="")
        self.assert_folders({})

    def test_a_renamed_admin_next_to_an_account_without_a_nextcloud(self):
        anna = self.scanning_admin("anna")
        self.account("bob", nextcloud_server_address="")
        self.download("anna", "a.jpg", anna)
        self.rename(anna, "annette")

        self.assert_folders({anna: "anna"})

    def test_a_renamed_admin_who_read_the_folder_of_a_deleted_account(self):
        anna = self.scanning_admin("anna")
        bob = self.account("bob")
        self.download("bob", "b.jpg", anna, bob)
        self.rename(anna, "annette")
        bob.delete()

        self.assert_folders({})

    def test_an_account_with_the_id_of_a_deleted_one(self):
        get_deleted_user()
        first = self.account("anna")
        self.download("anna", "a.jpg", first)
        used_id = first.pk
        first.delete()
        second = self.account("anna", id=used_id)
        self.download("anna", "b.jpg", second)

        self.assert_folders({})

    def test_the_id_of_a_deleted_account_whose_files_an_admin_still_has(self):
        admin = self.admin()
        first = self.account("anna")
        self.download("anna", "a.jpg", first, admin)
        used_id = first.pk
        Photo.objects.filter(owner=first).delete()
        first.delete()
        second = self.account("anna", id=used_id)
        self.download("anna", "b.jpg", second)

        self.assert_folders({})

    def test_the_id_of_a_deleted_account_that_only_had_copies_there(self):
        get_deleted_user()
        first = self.account("anna")
        self.copy("anna", self.in_the_library(first))
        used_id = first.pk
        first.delete()
        second = self.account("anna", id=used_id)
        self.download("anna", "b.jpg", second)

        self.assert_folders({})

    def test_an_older_photo_of_an_admin_with_the_same_content(self):
        admin = self.admin()
        older = self.in_the_library(admin)
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna)
        older.files.add(File.objects.get(path=self.path("anna", "a.jpg")))

        self.assert_folders({anna: "anna"})

    def test_names_that_differ_in_case(self):
        lower, upper = self.account("anna"), self.account("Anna")
        self.download("anna", "a.jpg", lower)
        self.download("Anna", "b.jpg", upper)
        one_folder = mock.patch.object(migration.os.path, "samefile")

        with one_folder as samefile:
            samefile.return_value = True
            self.assert_folders({})
            samefile.return_value = False
            self.assert_folders({lower: "anna", upper: "Anna"})

    def test_files_without_a_photo_keep_the_folder_too(self):
        anna = self.account("anna")
        self.download("anna", "a.jpg", anna)
        Photo.objects.all().delete()

        self.assert_folders({anna: "anna"})

    def test_the_number_of_queries_does_not_grow_with_the_files(self):
        admin = self.admin()
        anna = self.account("anna")

        def queries():
            with CaptureQueriesContext(connection) as captured:
                migration.folders_in_use(self.state_apps)
            return len(captured)

        self.download("anna", "first.jpg", anna)
        self.download("anna", "second.jpg", admin, anna)
        before = queries()
        for number in range(20):
            self.download("anna", f"{number}.jpg", anna, admin)
        self.assertEqual(before, queries())


@skipUnless(connection.vendor == "sqlite", "PostgreSQL never uses an id twice")
class UpgradeWithAnIdUsedTwiceTest(SimpleTestCase):
    databases = {"default"}

    def setUp(self):
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        settings_override = override_settings(DATA_ROOT=folder)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        before = connections["default"]
        entry = {**before.settings_dict, "NAME": os.path.join(folder, "db.sqlite3")}
        connections["default"] = load_backend(entry["ENGINE"]).DatabaseWrapper(
            entry, "default"
        )
        self.addCleanup(connections.__setitem__, "default", before)
        self.addCleanup(connections["default"].close)

    def migrate(self, name):
        with redirect_stdout(io.StringIO()):
            executor = MigrationExecutor(connections["default"])
            return executor.migrate([("api", name)]).apps

    def download(self, apps, user, name):
        path = os.path.join(
            settings.DATA_ROOT, "nextcloud_media", user.username, "Photos", name
        )
        file = apps.get_model("api", "File").objects.create(
            path=path, hash=f"{uuid.uuid4().hex}{user.pk}", type=File.IMAGE
        )
        return apps.get_model("api", "Photo").objects.create(
            owner=user, main_file=file, image_hash=file.hash, added_on=timezone.now()
        )

    def test_the_folder_of_the_deleted_account_stays_with_nobody(self):
        apps = self.migrate("0219_repair_turned_faces_job_type")
        accounts = apps.get_model("api", "User").objects
        keeper = accounts.create(username="keeper")
        deleted = accounts.create(username="deleted")
        first = accounts.create(username="anna")
        self.download(apps, keeper, "k.jpg")
        self.download(apps, first, "a.jpg")
        apps.get_model("api", "Photo").objects.filter(owner=first).update(owner=deleted)
        accounts.filter(pk=first.pk)._raw_delete("default")

        apps = self.migrate("0221_user_support_prompts")
        accounts = apps.get_model("api", "User").objects
        second = accounts.create(username="anna")
        self.assertEqual(first.pk, second.pk)
        self.download(apps, second, "b.jpg")

        apps = self.migrate("0271_nextcloud_folder")
        kept = apps.get_model("api", "NextcloudFolder").objects
        self.assertEqual(
            [(keeper.pk, "keeper")], list(kept.values_list("user", "name"))
        )
