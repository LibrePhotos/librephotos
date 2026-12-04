from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient

from api.accounts.this_computer import FORWARDING_HEADERS, from_this_computer
from api.runtime import desktop_app
from api.tests.infra.test_declared_responses import DeclaredResponseTestCase
from api.tests.utils import create_test_job, create_test_user
from librephotos import standalone, ways_to_open

INFO_URL = "/api/desktop-app/"
QUIT_URL = "/api/desktop-app/quit/"
HOST = "localhost:8000"
NOTHING = {"available": False, "platform": None, "opens_with": None}


def local_request(**meta):
    return SimpleNamespace(META={"REMOTE_ADDR": "127.0.0.1", "HTTP_HOST": HOST, **meta})


class FromThisComputerTest(SimpleTestCase):
    def test_the_programs_own_page_on_this_computer(self):
        for meta in (
            {},
            {"HTTP_HOST": "127.0.0.1:8001", "HTTP_ORIGIN": "http://127.0.0.1:8001"},
            {"HTTP_HOST": "[::1]:8000", "REMOTE_ADDR": "::1"},
            {"HTTP_ORIGIN": "http://localhost:8000"},
            {"HTTP_SEC_FETCH_SITE": "same-origin"},
        ):
            with self.subTest(meta=meta):
                self.assertTrue(from_this_computer(local_request(**meta)))

    def test_anything_else_is_not(self):
        for meta in (
            {"REMOTE_ADDR": "192.168.1.20"},
            {"REMOTE_ADDR": ""},
            {"REMOTE_ADDR": "unix"},
            {"HTTP_HOST": ""},
            {"HTTP_HOST": "evil.example:8000"},
            {"HTTP_HOST": "localhost.evil.example:8000"},
            {"HTTP_HOST": "192.168.1.20:8000"},
            {"HTTP_HOST": "[::1"},
            {"HTTP_ORIGIN": "https://evil.example"},
            {"HTTP_ORIGIN": "http://localhost:3000"},
            {"HTTP_ORIGIN": "null"},
            {"HTTP_SEC_FETCH_SITE": "cross-site"},
            {"HTTP_SEC_FETCH_SITE": "same-site"},
            *({name: "127.0.0.1"} for name in FORWARDING_HEADERS),
        ):
            with self.subTest(meta=meta):
                self.assertFalse(from_this_computer(local_request(**meta)))


@override_settings(ALLOWED_HOSTS=["*"])
class DesktopAppApiTest(DeclaredResponseTestCase):
    def setUp(self):
        self.quit = MagicMock()
        self.closing = False
        self.admin = create_test_user(is_admin=True, password="correct horse")
        self.client = self.signed_in(self.admin)
        self.register()
        self.addCleanup(desktop_app.register, None)

    def register(self):
        desktop_app.register(
            desktop_app.DesktopApp(
                platform="windows",
                quit=self.quit,
                is_closing=lambda: self.closing,
                opens_with=lambda: ways_to_open.DESKTOP_ICON,
            )
        )

    def signed_in(self, user, **headers):
        client = APIClient(HTTP_HOST=HOST, REMOTE_ADDR="127.0.0.1", **headers)
        answer = client.post(
            "/api/auth/token/obtain/",
            {"username": user.username, "password": "correct horse"},
            format="json",
        )
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {answer.json()['access']}")
        return client

    def ask_to_quit(self, client=None, body=None, **headers):
        client = client or self.client
        return client.post(QUIT_URL, body or {}, format="json", **headers)

    def test_the_admin_on_this_computer_sees_where_it_opens(self):
        answer = self.client.get(INFO_URL)
        self.assertEqual(
            answer.json(),
            {"available": True, "platform": "windows", "opens_with": "desktop_icon"},
        )

    def test_through_a_proxy_or_elsewhere_there_is_nothing_to_quit(self):
        self.assertEqual(
            self.client.get(INFO_URL, REMOTE_ADDR="192.168.1.20").json(), NOTHING
        )
        self.assertEqual(
            self.client.get(INFO_URL, HTTP_X_FORWARDED_FOR="127.0.0.1").json(), NOTHING
        )
        desktop_app.register(None)
        self.assertEqual(self.client.get(INFO_URL).json(), NOTHING)

    def test_quit(self):
        answer = self.ask_to_quit()
        self.assertEqual(answer.status_code, 202)
        self.assertEqual(answer.json()["opens_with"], "desktop_icon")
        self.quit.assert_called_once_with()

    def test_a_running_job_is_asked_about_first(self):
        create_test_job(self.admin)
        answer = self.ask_to_quit()
        self.assertEqual(answer.status_code, 409)
        self.assertEqual(answer.json()["errors"][0]["code"], "job_running")
        self.quit.assert_not_called()
        self.assertEqual(self.ask_to_quit(body={"force": True}).status_code, 202)
        self.quit.assert_called_once_with()

    def test_docker_and_other_installs_cannot_be_quit(self):
        desktop_app.register(None)
        answer = self.ask_to_quit()
        self.assertEqual(answer.status_code, 409)
        self.assertEqual(answer.json()["errors"][0]["code"], "not_supported")

    def test_only_from_this_computer(self):
        for headers in (
            {"REMOTE_ADDR": "192.168.1.20"},
            {"HTTP_X_FORWARDED_FOR": "127.0.0.1"},
            {"HTTP_HOST": "photos.example"},
            {"HTTP_ORIGIN": "https://evil.example"},
            {"HTTP_SEC_FETCH_SITE": "cross-site"},
        ):
            with self.subTest(headers=headers):
                answer = self.ask_to_quit(**headers)
                self.assertEqual(answer.status_code, 403)
                self.assertEqual(
                    answer.json()["errors"][0]["code"], "not_this_computer"
                )
        self.quit.assert_not_called()

    def test_only_an_admin_and_only_with_a_bearer_token(self):
        member = create_test_user(password="correct horse")
        self.assertEqual(self.ask_to_quit(self.signed_in(member)).status_code, 403)
        self.assertEqual(self.signed_in(member).get(INFO_URL).status_code, 403)
        with_cookie = self.signed_in(self.admin)
        with_cookie.credentials()
        self.assertIn("jwt", with_cookie.cookies)
        self.assertEqual(self.ask_to_quit(with_cookie).status_code, 401)
        with_session = APIClient(HTTP_HOST=HOST, REMOTE_ADDR="127.0.0.1")
        with_session.force_login(self.admin)
        self.assertEqual(self.ask_to_quit(with_session).status_code, 401)
        self.quit.assert_not_called()

    def test_while_closing_it_is_alive_but_not_ready(self):
        self.assertEqual(self.client.get("/api/healthz").json(), {"status": "ok"})
        self.closing = True
        self.assertEqual(
            self.client.get("/api/healthz").json(), {"status": "ok", "closing": True}
        )
        ready = self.client.get("/api/healthz/ready/")
        self.assertEqual(ready.status_code, 503)
        self.assertEqual(ready.json()["errors"][0]["code"], "closing")


class ClosingInstanceTest(TestCase):
    def test_a_second_start_does_not_open_a_closing_one(self):
        for health, running in (
            ({"status": "ok"}, True),
            ({"status": "ok", "closing": True}, False),
            ({"status": "ok", "failed": True}, False),
        ):
            answer = MagicMock()
            answer.json.return_value = health
            with (
                self.subTest(health=health),
                patch("requests.get", return_value=answer),
            ):
                self.assertIs(
                    standalone._already_running("http://localhost:8000/"), running
                )

    def test_the_program_offers_itself_when_the_server_starts(self):
        self.addCleanup(desktop_app.register, None)
        startup = standalone.Startup()
        standalone.offer_desktop_app(startup)
        app = desktop_app.current()
        assert app is not None
        self.assertEqual(app.opens_with(), ways_to_open.SAME_WAY)
        self.assertFalse(desktop_app.is_closing())
        app.quit()
        self.assertTrue(desktop_app.is_closing())
