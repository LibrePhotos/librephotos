from constance import config as site_config
from django.test import override_settings
from rest_framework.test import APIClient

from api.tests.infra.test_declared_responses import DeclaredResponseTestCase
from api.tests.utils import create_test_user


@override_settings(UPDATE_CHECK_ALLOWED=True, UPDATE_CHECK_COUNT_ALLOWED=True)
class UpdateCheckCountSettingTest(DeclaredResponseTestCase):
    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(create_test_user(is_admin=True))

    def post(self, data: dict[str, object]) -> dict[str, object]:
        response = self.client.post("/api/sitesettings", data, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_a_new_server_is_counted(self):
        body = self.assert_declared("/api/sitesettings/", "/api/sitesettings")
        self.assertIs(body["update_check_count"], True)
        self.assertIs(body["update_check_count_locked"], False)

    def test_others_see_none_of_it(self):
        member = APIClient()
        member.force_authenticate(create_test_user())
        for client in (APIClient(), member):
            body = client.get("/api/sitesettings").json()
            self.assertNotIn("update_check_count", body)
            self.assertNotIn("update_check_count_locked", body)

    def test_the_switch_turns_counting_off_and_on(self):
        body = self.post({"update_check_count": False})
        self.assertIs(body["update_check_count"], False)
        self.assertFalse(site_config.UPDATE_CHECK_COUNT)
        body = self.post({"update_check_count": True})
        self.assertIs(body["update_check_count"], True)

    def test_members_cannot_change_it(self):
        member = APIClient()
        member.force_authenticate(create_test_user())
        response = member.post(
            "/api/sitesettings", {"update_check_count": False}, format="json"
        )
        self.assertEqual(response.status_code, 403)
        self.assertTrue(site_config.UPDATE_CHECK_COUNT)

    def assert_locked(self):
        body = self.client.get("/api/sitesettings").json()
        self.assertIs(body["update_check_count_locked"], True)
        response = self.client.post(
            "/api/sitesettings", {"update_check_count": True}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()["errors"][0]["code"], "update_check_count_locked"
        )
        self.post({"update_check_count": False})
        self.assertFalse(site_config.UPDATE_CHECK_COUNT)

    @override_settings(UPDATE_CHECK_COUNT_ALLOWED=False)
    def test_update_check_count_false_locks_it_off(self):
        self.assert_locked()

    @override_settings(UPDATE_CHECK_ALLOWED=False)
    def test_update_check_false_locks_it_off(self):
        self.assert_locked()
