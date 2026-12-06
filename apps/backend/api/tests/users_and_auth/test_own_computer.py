from base64 import b64encode
from datetime import datetime, timedelta
from unittest.mock import MagicMock, patch

from allauth.socialaccount.models import SocialAccount
from constance import config as site_config
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from api.accounts import own_computer as own_rules
from api.accounts.first_setup import pending_setup_step
from api.accounts.window_reset import WindowResetTokens
from api.models import User
from api.runtime import desktop_app, own_computer
from api.runtime.own_computer import OwnComputer
from api.tests.utils import create_test_user
from librephotos.open_key import OpenKeys

OWN = "/api/own-computer/"
OPEN = "/api/own-computer/open/"
ENTER = "/api/own-computer/enter/"
DEVICES = "/api/own-computer/devices/"
OBTAIN = "/api/auth/token/obtain/"
CONFIRM = "/api/auth/password/reset/confirm/"
HERE = "localhost:8000"
PASSWORD = "strandhund"
FROM_ELSEWHERE = {
    "another device": {"REMOTE_ADDR": "192.168.1.30"},
    "a website that points its name here": {"HTTP_HOST": "evil.example"},
    "another website": {"HTTP_ORIGIN": "https://evil.example"},
    "a page without an origin": {"HTTP_ORIGIN": "null"},
    "an origin that is no address": {"HTTP_ORIGIN": "http://["},
    "another port of this computer": {"HTTP_ORIGIN": "http://localhost:3000"},
    "a request of another site": {"HTTP_SEC_FETCH_SITE": "cross-site"},
    "a proxy": {"HTTP_X_FORWARDED_FOR": "203.0.113.5"},
    "a tunnel": {"HTTP_CF_CONNECTING_IP": "203.0.113.5"},
}


class FakeDevices:
    port = 8000

    def __init__(self) -> None:
        self.is_open = False
        self.fails = False
        self.passwords_when_opened: list[bool] = []

    def open(self) -> None:
        if self.fails:
            raise OSError("taken")
        self.passwords_when_opened.append(
            all(user.has_usable_password() for user in User.objects.all())
        )
        self.is_open = True

    def close(self) -> None:
        self.is_open = False


@override_settings(ALLOWED_HOSTS=["*"])
class OwnComputerTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.keys = OpenKeys(b"s" * 32)
        self.devices = FakeDevices()
        self.windows: list[str] = []
        self.confirmation = "confirmed"
        self.asked: list[str] = []
        self.client = APIClient(HTTP_HOST=HERE)
        self.start()
        self.addCleanup(own_computer.register, None)

    def start(self, given: bool = False) -> None:
        own_computer.register(
            OwnComputer(
                keys=None if given else self.keys,
                other_devices=None if given else self.devices,
                open_window=lambda: self.windows.append("photos") is None,
                open_password_window=lambda token: self.windows.append(token) is None,
                confirm_owner=self.confirm_owner,
                home_address=lambda: "http://192.168.1.20:8000",
            )
        )

    def confirm_owner(self, reason: str) -> str:
        self.asked.append(reason)
        return self.confirmation

    def sign_up(self, **more: str | bool):
        return self.client.post(
            "/api/user/",
            {"first_name": "Heinz", "last_name": "Müller", **more},
            format="json",
        )

    def make_owner(self) -> User:
        answer = self.sign_up(open_key=self.keys.issue())
        self.assertEqual(201, answer.status_code, answer.content)
        return User.objects.get()

    def enter(self, key: str | None = None, **headers: str):
        return self.client.post(
            ENTER, {"key": key or self.keys.issue()}, format="json", **headers
        )

    def signed_in(self, answer) -> APIClient:
        client = APIClient(HTTP_HOST=HERE)
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {answer.json()['access']}")
        return client

    def assertRefused(self, answer, status: int, code: str) -> None:
        self.assertEqual(status, answer.status_code, answer.content)
        self.assertEqual(code, answer.json()["errors"][0]["code"])


class QuitTest(OwnComputerTestCase):
    def setUp(self):
        super().setUp()
        self.quit = MagicMock()
        self.autostart = MagicMock(is_on=MagicMock(return_value=False))
        desktop_app.register(
            desktop_app.DesktopApp(
                platform="windows",
                quit=self.quit,
                is_closing=lambda: False,
                opens_with=lambda: "start_menu",
                started_at=timezone.now(),
                show_files=MagicMock(),
                autostart=self.autostart,
            )
        )
        self.addCleanup(desktop_app.register, None)

    def test_the_person_without_a_password_can_quit(self):
        self.make_owner()
        mine = self.signed_in(self.enter())

        self.assertTrue(mine.get("/api/desktop-app/").json()["available"])
        self.assertEqual(202, mine.post("/api/desktop-app/quit/").status_code)
        self.quit.assert_called_once_with()

    def test_the_person_without_a_password_says_if_it_starts_with_the_computer(self):
        self.make_owner()
        mine = self.signed_in(self.enter())

        answer = mine.post(
            "/api/desktop-app/start-with-computer/", {"on": True}, format="json"
        )

        self.assertEqual(200, answer.status_code)
        self.autostart.set.assert_called_once_with(True)

    def test_nobody_else_on_the_computer_can(self):
        self.make_owner()

        self.assertEqual(401, self.client.get("/api/desktop-app/").status_code)
        for action in ("quit", "start-with-computer"):
            answer = self.client.post(f"/api/desktop-app/{action}/")
            self.assertEqual(401, answer.status_code)
        self.quit.assert_not_called()
        self.autostart.set.assert_not_called()


class FirstAccountTest(OwnComputerTestCase):
    def test_the_first_account_needs_no_password_with_a_key(self):
        owner = self.make_owner()

        self.assertEqual("heinz", owner.username)
        self.assertTrue(owner.is_superuser)
        self.assertFalse(owner.has_usable_password())
        self.assertEqual("library", pending_setup_step(owner))

    def test_a_password_can_still_be_chosen(self):
        answer = self.sign_up(password=PASSWORD, open_key=self.keys.issue())

        self.assertEqual(201, answer.status_code)
        self.assertTrue(User.objects.get().check_password(PASSWORD))

    def test_without_a_good_key_a_password_is_needed(self):
        used = self.keys.issue()
        self.keys.redeem(used)
        for key in ("", "x", used, OpenKeys(b"o" * 32).issue()):
            with self.subTest(key):
                self.assertRefused(
                    self.sign_up(**({"open_key": key} if key else {})),
                    400,
                    "password_needed",
                )
        self.assertFalse(User.objects.exists())

    def test_a_key_is_worth_nothing_from_elsewhere(self):
        for who, headers in FROM_ELSEWHERE.items():
            with self.subTest(who):
                answer = self.client.post(
                    "/api/user/",
                    {"first_name": "Eve", "open_key": self.keys.issue()},
                    format="json",
                    **headers,
                )
                self.assertRefused(answer, 400, "password_needed")

    def test_other_installations_always_need_a_password(self):
        own_computer.register(None)
        self.assertRefused(
            self.sign_up(open_key=self.keys.issue()), 400, "password_needed"
        )
        self.start(given=True)
        self.assertRefused(
            self.sign_up(open_key=self.keys.issue()), 400, "password_needed"
        )

    def test_only_the_first_account_goes_without(self):
        create_test_user(is_admin=True)
        site_config.ALLOW_REGISTRATION = True

        self.assertRefused(
            self.sign_up(open_key=self.keys.issue()), 400, "password_needed"
        )


class EnterTest(OwnComputerTestCase):
    def test_the_window_is_signed_in_like_after_a_password(self):
        owner = self.make_owner()

        answer = self.enter()

        self.assertEqual(200, answer.status_code, answer.content)
        self.assertTrue(answer.cookies["jwt"]["httponly"])
        self.assertTrue(answer.cookies["jwt"]["max-age"])
        me = self.signed_in(answer).get(f"/api/user/{owner.pk}/")
        self.assertFalse(me.json()["has_password"])

    def test_a_key_lets_in_once(self):
        self.make_owner()
        key = self.keys.issue()

        self.assertEqual(200, self.enter(key).status_code)
        self.assertRefused(self.enter(key), 403, "key_refused")

    def test_nobody_else_gets_in(self):
        self.make_owner()
        for who, headers in FROM_ELSEWHERE.items():
            with self.subTest(who):
                self.assertRefused(self.enter(**headers), 403, "not_this_computer")

    def assertNoEntry(self) -> None:
        self.assertRefused(self.enter(), 403, "key_refused")

    def test_not_while_others_can_connect(self):
        self.make_owner()
        self.devices.is_open = True

        self.assertNoEntry()
        self.assertEqual("password_first", self.client.get(OWN).json()["entry"])

    def test_not_with_an_address_of_its_own(self):
        self.make_owner()
        self.start(given=True)

        self.assertNoEntry()
        self.assertEqual("password_first", self.client.get(OWN).json()["entry"])

    def test_not_outside_the_program(self):
        self.make_owner()
        own_computer.register(None)

        self.assertNoEntry()
        self.assertEqual(
            {"here": False, "entry": "password", "asks": False},
            self.client.get(OWN).json(),
        )

    def test_not_on_a_demo_site(self):
        self.make_owner()

        with override_settings(DEMO_SITE=True):
            self.assertEqual(403, self.enter().status_code)
            self.assertEqual(
                {"here": False, "entry": "password", "asks": False},
                self.client.get(OWN).json(),
            )

    def test_not_into_an_account_with_a_password(self):
        create_test_user(is_admin=True, password=PASSWORD)

        self.assertNoEntry()

    def test_not_into_an_account_of_a_single_sign_on(self):
        owner = self.make_owner()
        SocialAccount.objects.create(user=owner, provider="keycloak", uid="1")

        self.assertNoEntry()
        self.assertEqual("password", self.client.get(OWN).json()["entry"])

    def test_not_with_a_second_account(self):
        self.make_owner()
        create_test_user(username="anna", password=PASSWORD)

        self.assertNoEntry()
        self.assertEqual("password_first", self.client.get(OWN).json()["entry"])

    def test_a_refused_key_is_not_used_up(self):
        self.make_owner()
        key = self.keys.issue()
        self.devices.is_open = True
        self.enter(key)
        self.devices.is_open = False

        self.assertEqual(200, self.enter(key).status_code)

    def test_an_account_without_a_password_has_no_other_way_in(self):
        owner = self.make_owner()
        for password in ("", owner.password, "!"):
            with self.subTest(password):
                answer = self.client.post(
                    OBTAIN, {"username": "heinz", "password": password}, format="json"
                )
                self.assertIn(answer.status_code, (400, 401))
        basic = b64encode(f"heinz:{owner.password}".encode()).decode()

        answer = self.client.get(
            "/api/firsttimesetup/step/", HTTP_AUTHORIZATION=f"Basic {basic}"
        )

        self.assertEqual(401, answer.status_code)

    def test_a_second_account_waits_for_a_password(self):
        self.make_owner()
        client = self.signed_in(self.enter())

        answer = client.post(
            "/api/user/", {"username": "anna", "password": PASSWORD}, format="json"
        )

        self.assertRefused(answer, 409, "password_first")
        self.assertEqual(1, User.objects.count())


class WindowTest(OwnComputerTestCase):
    def ask(self, page: str, **headers: str):
        return self.client.post(OPEN, {"page": page}, format="json", **headers)

    def test_the_program_opens_it_and_the_answer_holds_no_key(self):
        self.make_owner()
        self.assertEqual(
            {"here": True, "entry": "window", "asks": False},
            self.client.get(OWN).json(),
        )

        answer = self.ask("photos")

        self.assertEqual({"answer": "opened"}, answer.json())
        self.assertEqual(["photos"], self.windows)
        self.assertEqual([], self.asked)

    def test_nobody_else_can_ask(self):
        self.make_owner()
        for who, headers in FROM_ELSEWHERE.items():
            with self.subTest(who):
                self.assertRefused(
                    self.ask("password", **headers), 403, "not_this_computer"
                )
                self.assertEqual(
                    {"here": False, "entry": "password", "asks": False},
                    self.client.get(OWN, **headers).json(),
                )
        own_computer.register(None)
        self.assertRefused(self.ask("password"), 409, "not_supported")
        self.assertEqual([], self.windows)
        self.assertEqual([], self.asked)

    def test_it_is_limited(self):
        self.make_owner()
        statuses = [self.ask("photos").status_code for _ in range(6)]

        self.assertEqual([200] * 5 + [429], statuses)

    def test_no_password_window_without_a_confirmation(self):
        create_test_user(is_admin=True, password=PASSWORD)
        for answer in ("cancelled", "unavailable", "busy"):
            with self.subTest(answer):
                self.confirmation = answer
                self.assertEqual({"answer": answer}, self.ask("password").json())
        self.assertEqual([], self.windows)
        self.assertEqual(["new_password"] * 3, self.asked)

    def reset(self, window: str, **headers: str):
        uid, token = window.split(".")
        reset = {"uid": uid, "token": token, "new_password": "neuer strandhund"}
        return self.client.post(CONFIRM, reset, format="json", **headers)

    def test_the_password_window_is_for_this_computer_and_for_an_hour(self):
        admin = create_test_user(is_admin=True, password=PASSWORD)
        self.ask("password")
        for who, headers in FROM_ELSEWHERE.items():
            with self.subTest(who):
                answer = self.reset(self.windows[0], **headers)
                self.assertRefused(answer, 400, "invalid_reset_link")
        made = datetime.now()
        for minutes, status in ((61, 400), (59, 200)):
            later = made + timedelta(minutes=minutes)
            with patch.object(WindowResetTokens, "_now", lambda _self, at=later: at):
                self.assertEqual(status, self.reset(self.windows[0]).status_code)
        admin.refresh_from_db()
        self.assertTrue(admin.check_password("neuer strandhund"))

    def test_a_forgotten_password_is_replaced_with_the_ordinary_reset(self):
        admin = create_test_user(is_admin=True, password=PASSWORD)
        create_test_user(username="anna", is_admin=True)
        session = self.client.post(
            OBTAIN, {"username": admin.username, "password": PASSWORD}, format="json"
        )
        self.start(given=True)

        self.ask("password")
        answer = self.reset(self.windows[0])

        self.assertEqual(200, answer.status_code, answer.content)
        self.assertEqual(admin.username, answer.json()["username"])
        admin.refresh_from_db()
        self.assertTrue(admin.check_password("neuer strandhund"))
        self.assertEqual(400, self.reset(self.windows[0]).status_code)
        old = self.signed_in(session).get(f"/api/user/{admin.pk}/")
        self.assertEqual(401, old.status_code)


class OtherDevicesTest(OwnComputerTestCase):
    def setUp(self):
        super().setUp()
        self.owner = self.make_owner()
        self.mine = self.signed_in(self.enter())

    def switch(self, allow: bool, client: APIClient | None = None, **more: str):
        return (client or self.mine).post(
            DEVICES, {"allow": allow, **more}, format="json"
        )

    def test_the_password_is_stored_before_the_address_opens(self):
        self.assertEqual(
            {
                "state": "this_computer",
                "can_change": True,
                "address": None,
                "needs_password": True,
            },
            self.mine.get(DEVICES).json(),
        )

        answer = self.switch(True, password=PASSWORD)

        self.assertEqual(
            {
                "state": "home_network",
                "can_change": True,
                "address": "http://192.168.1.20:8000",
                "needs_password": False,
            },
            answer.json(),
        )
        self.assertEqual([True], self.devices.passwords_when_opened)
        self.assertTrue(site_config.OTHER_DEVICES)

    def test_the_browser_that_switched_stays_signed_in_and_others_do_not(self):
        answer = self.switch(True, password=PASSWORD)

        self.assertEqual(401, self.mine.get(DEVICES).status_code)
        renewed = APIClient(HTTP_HOST=HERE)
        renewed.credentials(
            HTTP_AUTHORIZATION=f"Bearer {answer.cookies['access'].value}"
        )
        self.assertEqual(200, renewed.get(DEVICES).status_code)
        self.assertRefused(self.enter(), 403, "key_refused")
        answer = self.client.post(
            OBTAIN, {"username": "Heinz Müller", "password": PASSWORD}, format="json"
        )
        self.assertEqual(200, answer.status_code)

    def test_without_a_password_nothing_opens(self):
        self.assertRefused(self.switch(True), 409, "password_first")
        self.assertEqual(400, self.switch(True, password="ab").status_code)

        self.assertFalse(self.devices.is_open)
        self.assertFalse(site_config.OTHER_DEVICES)

    def test_a_password_that_exists_is_left_alone(self):
        self.owner.set_password(PASSWORD)
        self.owner.save()
        client = APIClient(HTTP_HOST=HERE)
        client.force_authenticate(self.owner)

        self.assertEqual(200, self.switch(True, client, password="another").status_code)

        self.owner.refresh_from_db()
        self.assertTrue(self.owner.check_password(PASSWORD))

    def test_an_address_that_cannot_open_takes_the_choice_back(self):
        self.devices.fails = True

        with self.assertLogs(own_rules.logger, "WARNING"):
            answer = self.switch(True, password=PASSWORD)

        self.assertEqual("this_computer", answer.json()["state"])
        self.assertFalse(answer.json()["needs_password"])
        self.assertIn("refresh", answer.cookies)
        self.assertFalse(site_config.OTHER_DEVICES)
        self.owner.refresh_from_db()
        self.assertTrue(self.owner.check_password(PASSWORD))

    def test_a_crash_before_the_address_opens_is_made_up_at_the_next_start(self):
        with (
            patch.object(self.devices, "open", side_effect=SystemExit),
            self.assertRaises(SystemExit),
        ):
            self.switch(True, password=PASSWORD)
        self.assertFalse(self.devices.is_open)

        self.next_start()

        self.assertEqual([True], self.devices.passwords_when_opened)

    def test_only_this_computer_again(self):
        self.switch(True, password=PASSWORD)
        self.owner.refresh_from_db()
        client = APIClient(HTTP_HOST=HERE)
        client.force_authenticate(self.owner)

        self.assertEqual("this_computer", self.switch(False, client).json()["state"])

        self.assertFalse(self.devices.is_open)
        self.next_start()
        self.assertFalse(self.devices.is_open)
        self.owner.refresh_from_db()
        self.assertTrue(self.owner.has_usable_password())

    def next_start(self) -> None:
        self.devices.is_open = False
        own = own_computer.current()
        assert own is not None
        own_rules.reopen(own)

    def test_the_choice_alone_opens_nothing_without_a_password(self):
        site_config.OTHER_DEVICES = True

        self.next_start()

        self.assertFalse(self.devices.is_open)

    def test_the_profile_takes_a_first_password_here_however_old_the_sign_in_is(self):
        owner = self.owner
        client = self.mine
        body = {"password": PASSWORD}
        with patch("api.serializers.user.RECENT_SIGN_IN_SECONDS", -1):
            elsewhere = client.patch(
                f"/api/user/{owner.pk}/",
                body,
                format="json",
                REMOTE_ADDR="192.168.1.30",
            )
            here = client.patch(f"/api/user/{owner.pk}/", body, format="json")

        self.assertRefused(elsewhere, 403, "reauthentication_required")
        self.assertEqual(200, here.status_code, here.content)
        owner.refresh_from_db()
        self.assertTrue(owner.check_password(PASSWORD))
        self.assertFalse(site_config.OTHER_DEVICES)

    def test_only_an_admin_on_this_computer_can_change_it(self):
        self.assertEqual(401, self.switch(True, self.client).status_code)
        for who, headers in FROM_ELSEWHERE.items():
            with self.subTest(who):
                answer = self.mine.post(
                    DEVICES,
                    {"allow": True, "password": PASSWORD},
                    format="json",
                    **headers,
                )
                self.assertRefused(answer, 403, "not_this_computer")
                self.assertFalse(self.mine.get(DEVICES, **headers).json()["can_change"])
        self.assertFalse(self.devices.is_open)

    def test_an_address_of_its_own_is_left_alone(self):
        self.start(given=True)

        answer = self.mine.get(DEVICES).json()

        self.assertEqual(("given", False), (answer["state"], answer["can_change"]))
        self.assertRefused(self.switch(False), 409, "address_given")
        self.assertRefused(self.switch(True, password=PASSWORD), 409, "address_given")
        own = own_computer.current()
        assert own is not None
        own_rules.reopen(own)

    def test_a_server_says_so(self):
        own_computer.register(None)

        self.assertEqual("server", self.mine.get(DEVICES).json()["state"])
        self.assertRefused(self.switch(True), 409, "not_supported")
