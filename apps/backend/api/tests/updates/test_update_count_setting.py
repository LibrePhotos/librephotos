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

    def test_a_new_server_is_not_counted_and_asks(self):
        body = self.assert_declared("/api/sitesettings/", "/api/sitesettings")
        self.assertIs(body["update_check_count"], False)
        self.assertIs(body["update_check_count_asked"], False)
        self.assertIs(body["update_check_count_locked"], False)

    def test_others_see_none_of_it(self):
        member = APIClient()
        member.force_authenticate(create_test_user())
        for client in (APIClient(), member):
            body = client.get("/api/sitesettings").json()
            for key in (
                "update_check_count",
                "update_check_count_asked",
                "update_check_count_locked",
            ):
                self.assertNotIn(key, body)

    def test_yes_counts_and_answers_the_question(self):
        body = self.post({"update_check_count": True})
        self.assertIs(body["update_check_count"], True)
        self.assertIs(body["update_check_count_asked"], True)
        self.assertTrue(site_config.UPDATE_CHECK_COUNT)

    def test_no_answers_the_question_without_counting(self):
        body = self.post({"update_check_count": False})
        self.assertIs(body["update_check_count"], False)
        self.assertIs(body["update_check_count_asked"], True)

    def test_closing_the_question_answers_it(self):
        body = self.post({"update_check_count_asked": True})
        self.assertIs(body["update_check_count"], False)
        self.assertIs(body["update_check_count_asked"], True)

    def test_posting_asked_false_does_not_ask_again(self):
        site_config.UPDATE_CHECK_COUNT_ASKED = True
        body = self.post({"update_check_count_asked": False, "update_check": True})
        self.assertIs(body["update_check_count_asked"], True)
        self.post({"update_check_count_asked": False})
        self.assertTrue(site_config.UPDATE_CHECK_COUNT_ASKED)

    def test_turning_it_off_later_stops_the_count(self):
        self.post({"update_check_count": True})
        body = self.post({"update_check_count": False})
        self.assertIs(body["update_check_count"], False)
        self.assertFalse(site_config.UPDATE_CHECK_COUNT)

    def test_members_cannot_answer(self):
        member = APIClient()
        member.force_authenticate(create_test_user())
        response = member.post(
            "/api/sitesettings", {"update_check_count": True}, format="json"
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(site_config.UPDATE_CHECK_COUNT)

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
        self.assertFalse(site_config.UPDATE_CHECK_COUNT)
        self.post({"update_check_count": False})

    @override_settings(UPDATE_CHECK_COUNT_ALLOWED=False)
    def test_update_check_count_false_locks_it_off(self):
        self.assert_locked()

    @override_settings(UPDATE_CHECK_ALLOWED=False)
    def test_update_check_false_locks_it_off(self):
        self.assert_locked()
