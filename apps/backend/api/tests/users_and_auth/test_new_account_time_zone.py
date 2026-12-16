from constance.test import override_config
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from api.models import User
from api.tests.utils import create_test_user


class NewAccountTimeZoneTest(TestCase):
    def setUp(self) -> None:
        self.client = APIClient()

    def _sign_up(self, name: str, **fields: str) -> User:
        response = self.client.post(
            "/api/user/",
            {"first_name": name, "password": "long-enough-9", **fields},
            format="json",
        )
        self.assertEqual(201, response.status_code, response.content)
        self.assertNotIn("default_timezone", response.json())
        return User.objects.get(username=response.json()["username"])

    def test_the_first_account_gets_the_browsers_zone(self) -> None:
        admin = self._sign_up("Ann", default_timezone="Europe/Berlin")

        self.assertTrue(admin.is_superuser)
        self.assertEqual("Europe/Berlin", admin.default_timezone)

    def test_an_old_name_of_a_zone_is_known(self) -> None:
        admin = self._sign_up("Ann", default_timezone="Asia/Calcutta")

        self.assertEqual("Asia/Calcutta", admin.default_timezone)

    def test_a_zone_the_server_does_not_know_does_not_stop_the_sign_up(self) -> None:
        admin = self._sign_up("Ann", default_timezone="Mars/Olympus")

        self.assertEqual("UTC", admin.default_timezone)

    @override_config(ALLOW_REGISTRATION=True)
    def test_without_one_it_is_the_administrators(self) -> None:
        create_test_user(is_admin=True, default_timezone="Asia/Tokyo")

        self.assertEqual("Asia/Tokyo", self._sign_up("Ben").default_timezone)

    def test_an_account_made_on_the_command_line_gets_the_administrators(self) -> None:
        create_test_user(is_admin=True, default_timezone="Asia/Tokyo")

        call_command("createuser", "ben", "ben@example.org", password="long-enough-9")

        self.assertEqual(
            "Asia/Tokyo", User.objects.get(username="ben").default_timezone
        )

    def test_a_user_an_administrator_adds_gets_the_administrators(self) -> None:
        admin = create_test_user(is_admin=True, default_timezone="Asia/Tokyo")
        self.client.force_authenticate(user=admin)

        response = self.client.post(
            "/api/user/",
            {"username": "ben", "first_name": "Ben", "password": "long-enough-9"},
            format="json",
        )

        self.assertEqual(201, response.status_code, response.content)
        self.assertEqual(
            "Asia/Tokyo", User.objects.get(username="ben").default_timezone
        )
