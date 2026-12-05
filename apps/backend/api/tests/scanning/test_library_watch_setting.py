from io import StringIO
from unittest import mock

from constance import config as site_config
from constance.test import override_config
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from api.directory_watcher.event_places import Place
from api.models import LibraryLook
from api.tests.utils import create_test_user


class NewInstallationTest(TestCase):
    @override_config(LIBRARY_WATCH=False)
    def test_an_installation_without_a_user_turns_it_on(self):
        call_command("start_upgrade_tasks", stdout=StringIO())

        self.assertTrue(site_config.LIBRARY_WATCH)

    @override_config(LIBRARY_WATCH=False)
    def test_an_installation_with_a_user_is_left_as_it_is(self):
        create_test_user()

        call_command("start_upgrade_tasks", stdout=StringIO())

        self.assertFalse(site_config.LIBRARY_WATCH)


class LibraryWatchSettingTest(TestCase):
    def setUp(self):
        self.admin = create_test_user(is_admin=True)
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin)

    def settings_of(self, user):
        self.client.force_authenticate(user=user)
        return self.client.get("/api/sitesettings").json()

    @override_config(LIBRARY_WATCH=False)
    def test_an_admin_turns_it_on_and_off(self):
        with mock.patch(
            "api.views.site_settings.do_all_models_exist", return_value=True
        ):
            for value in (True, False):
                answer = self.client.post(
                    "/api/sitesettings", {"library_watch": value}, format="json"
                )

                self.assertEqual(answer.status_code, 200)
                self.assertIs(answer.json()["library_watch"], value)
                self.assertIs(site_config.LIBRARY_WATCH, value)

    @override_config(LIBRARY_WATCH=True)
    def test_only_an_admin_sees_it(self):
        self.assertTrue(self.settings_of(self.admin)["library_watch"])
        self.assertNotIn("library_watch", self.settings_of(create_test_user()))

    @override_config(LIBRARY_WATCH=True)
    def test_says_when_the_system_allows_too_few_folders(self):
        look = LibraryLook.objects.create(
            owner=self.admin, places={"/library": str(Place.LOCAL)}
        )
        self.assertFalse(self.settings_of(self.admin)["library_watch_limited"])

        look.places = {"/library": str(Place.LIMITED)}
        look.save()
        self.assertTrue(self.settings_of(self.admin)["library_watch_limited"])

        with override_config(LIBRARY_WATCH=False):
            self.assertFalse(self.settings_of(self.admin)["library_watch_limited"])
