import os
import shutil
import tempfile
from unittest.mock import patch

from constance.test import override_config
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.accounts import directories
from api.accounts.directories import auto_create_user_directory
from api.models import LibraryFolder, User
from api.serializers import user as user_serializers
from api.tests.utils import create_test_user


def admin_client(admin):
    client = APIClient()
    client.force_authenticate(user=admin)
    return client


def error_fields(answer):
    return [error["field"] for error in answer.json()["errors"]]


class LibraryFolderClaimTest(TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="lp-claims-")
        self.addCleanup(shutil.rmtree, self.root, True)
        self.family = os.path.join(self.root, "family")
        self.kids = os.path.join(self.family, "kids")
        self.alice_home = os.path.join(self.root, "alice")
        for folder in (self.kids, self.alice_home):
            os.makedirs(folder)
        self.admin = create_test_user(is_admin=True)
        self.alice = create_test_user(scan_directory=self.alice_home)
        self.bob = create_test_user()
        settings = override_settings(DATA_ROOT=self.root)
        settings.enable()
        self.addCleanup(settings.disable)

    def competing(self, target, competitor, module=directories):
        real = getattr(module, target)
        ran = []
        started = []

        def run_competitor_once(*args, **kwargs):
            if not started:
                started.append(True)
                ran.append(competitor())
            return real(*args, **kwargs)

        return patch.object(module, target, side_effect=run_competitor_once), ran

    def after_the_checks(self, competitor):
        return self.competing("assign_fields", competitor, user_serializers)

    def give_bob(self, path):
        return admin_client(self.admin).patch(
            f"/api/manage/user/{self.bob.pk}/", {"scan_directory": path}, format="json"
        )

    def stored(self, user):
        return User.objects.get(pk=user.pk).scan_directory

    def test_a_scan_directory_claimed_while_another_is_checked_is_refused(self):
        competitor, ran = self.after_the_checks(lambda: self.give_bob(self.kids))
        with competitor:
            answer = admin_client(self.admin).patch(
                f"/api/manage/user/{self.alice.pk}/",
                {"scan_directory": self.family},
                format="json",
            )

        self.assertEqual(200, ran[0].status_code, ran[0].content)
        self.assertEqual(400, answer.status_code, answer.content)
        self.assertEqual(self.kids, self.stored(self.bob))
        self.assertEqual(self.alice_home, self.stored(self.alice))

    def test_an_upload_folder_claimed_while_another_is_checked_is_refused(self):
        competitor, ran = self.after_the_checks(lambda: self.give_bob(self.kids))
        with competitor:
            answer = admin_client(self.admin).patch(
                f"/api/manage/user/{self.alice.pk}/",
                {"upload_directory": self.family},
                format="json",
            )

        self.assertEqual(200, ran[0].status_code, ran[0].content)
        self.assertEqual(400, answer.status_code, answer.content)
        self.assertEqual(["upload_directory"], error_fields(answer))
        self.assertEqual(self.kids, self.stored(self.bob))
        self.assertEqual("", User.objects.get(pk=self.alice.pk).upload_directory)

    def test_a_library_folder_added_while_a_scan_directory_is_set_is_refused(self):
        competitor, ran = self.competing(
            "_reject_overlap_with_main_folders", lambda: self.give_bob(self.kids)
        )
        with competitor:
            answer = admin_client(self.admin).post(
                f"/api/manage/user/{self.alice.pk}/library-folders/",
                {"path": self.family},
                format="json",
            )

        self.assertEqual(200, ran[0].status_code, ran[0].content)
        self.assertEqual(400, answer.status_code, answer.content)
        self.assertEqual(["path"], error_fields(answer))
        self.assertFalse(LibraryFolder.objects.owned_by(self.alice).exists())
        self.assertEqual(self.kids, self.stored(self.bob))

    def test_two_library_folder_adds_that_overlap_leave_one(self):
        bob_home = os.path.join(self.root, "bob")
        os.makedirs(bob_home)
        User.objects.filter(pk=self.bob.pk).update(scan_directory=bob_home)

        def bob_adds_kids():
            return admin_client(self.admin).post(
                f"/api/manage/user/{self.bob.pk}/library-folders/",
                {"path": self.kids},
                format="json",
            )

        competitor, ran = self.competing(
            "_reject_overlap_with_main_folders", bob_adds_kids
        )
        with competitor:
            answer = admin_client(self.admin).post(
                f"/api/manage/user/{self.alice.pk}/library-folders/",
                {"path": self.family},
                format="json",
            )

        self.assertEqual(201, ran[0].status_code, ran[0].content)
        self.assertEqual(400, answer.status_code, answer.content)
        self.assertFalse(LibraryFolder.objects.owned_by(self.alice).exists())
        self.assertEqual(
            [self.kids],
            list(
                LibraryFolder.objects.owned_by(self.bob).values_list("path", flat=True)
            ),
        )

    def test_a_new_users_folder_claimed_meanwhile_is_not_assigned(self):
        carol = create_test_user(username="carol")
        candidate = os.path.join(self.root, "carol")

        def bob_takes_it():
            User.objects.filter(pk=self.bob.pk).update(scan_directory=candidate)

        competitor, _ = self.competing("_create_folder", bob_takes_it)
        with override_config(AUTO_CREATE_USER_DIRECTORY=True), competitor:
            auto_create_user_directory(carol)

        self.assertEqual("", self.stored(carol))
        self.assertEqual(candidate, self.stored(self.bob))
