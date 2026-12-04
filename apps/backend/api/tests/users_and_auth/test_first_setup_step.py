from constance import config as site_config
from django.test import TestCase
from rest_framework.test import APIClient

from api.accounts import first_setup
from api.models import User
from api.tests.utils import create_test_user

URL = "/api/firsttimesetup/step/"
SIGNUP = {
    "username": "heinz",
    "password": "correct horse",
    "email": "heinz@example.com",
    "first_name": "Heinz",
    "last_name": "Example",
}


def client_of(user: User) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


class FirstSetupStepTest(TestCase):
    def setUp(self):
        response = APIClient().post("/api/user/", SIGNUP, format="json")
        self.assertEqual(201, response.status_code, response.content)
        self.admin = User.objects.get(username="heinz")
        self.client = client_of(self.admin)

    def step(self, client=None):
        response = (client or self.client).get(URL)
        self.assertEqual(200, response.status_code)
        return response.json()["next_step"]

    def save(self, step, client=None):
        response = (client or self.client).patch(
            URL, {"next_step": step}, format="json"
        )
        self.assertEqual(200, response.status_code, response.content)
        return response.json()["next_step"]

    def test_the_setup_goes_on_after_the_account(self):
        self.assertEqual("settings", self.step())

    def test_it_resumes_at_the_first_unfinished_step(self):
        self.assertEqual("library", self.save("library"))
        self.assertEqual("library", self.step())

    def test_another_tab_that_is_behind_does_not_move_it_back(self):
        self.save("workers")

        self.assertEqual("workers", self.save("errors"))
        self.assertEqual("workers", self.step())

    def test_it_ends_for_good(self):
        self.assertIsNone(self.save(None))
        self.assertIsNone(self.save("library"))
        self.assertIsNone(self.step())

    def test_only_the_first_admin_sees_it(self):
        second = client_of(create_test_user(is_admin=True))

        self.assertIsNone(self.step(second))
        self.assertIsNone(self.save(None, second))
        self.assertEqual("settings", self.step())

    def test_a_later_account_does_not_start_it_again(self):
        self.save(None)
        site_config.ALLOW_REGISTRATION = True

        response = APIClient().post(
            "/api/user/",
            {**SIGNUP, "username": "mara", "email": "mara@example.com"},
            format="json",
        )

        self.assertEqual(201, response.status_code, response.content)
        self.assertIsNone(self.step())

    def test_an_unknown_step_is_refused(self):
        response = self.client.patch(URL, {"next_step": "account"}, format="json")

        self.assertEqual(400, response.status_code)
        self.assertEqual("settings", self.step())

    def test_a_stored_value_of_another_version_ends_it(self):
        site_config.FIRST_SETUP_STEP = "passkeys"

        self.assertIsNone(self.step())

    def test_users_and_visitors_are_refused(self):
        self.assertEqual(403, client_of(create_test_user()).get(URL).status_code)
        self.assertEqual(401, APIClient().get(URL).status_code)


class InstalledBeforeTest(TestCase):
    def test_an_existing_installation_never_sees_it(self):
        admin = create_test_user(is_admin=True)

        self.assertIsNone(first_setup.pending_setup_step(admin))
        self.assertIsNone(client_of(admin).get(URL).json()["next_step"])
