from allauth.socialaccount.models import SocialAccount
from constance import config as site_config

from api.models import User
from api.runtime import own_computer
from api.runtime.own_computer import PAUSE_SECONDS, Presence
from api.tests.users_and_auth.test_own_computer import (
    DEVICES,
    OBTAIN,
    OWN,
    PASSWORD,
    OwnComputerTestCase,
)
from api.tests.utils import create_test_user

ASKING = "/api/own-computer/asking/"
REFRESH = "/api/auth/token/refresh/"
REFUSALS = {
    "cancelled": "not_confirmed",
    "unavailable": "cannot_ask",
}


class AskingTestCase(OwnComputerTestCase):
    def ask(self, client, wanted: bool):
        return client.post(ASKING, {"ask": wanted}, format="json")

    def sees_photos(self, answer) -> bool:
        return self.signed_in(answer).get(DEVICES).status_code == 200

    def go_on(self, answer):
        return self.client.post(
            REFRESH, {"refresh": answer.json()["refresh"]}, format="json"
        )

    def wait(self, seconds: float) -> None:
        presence = own_computer.current().presence
        presence._seen = {each: at - seconds for each, at in presence._seen.items()}


class SetupTest(AskingTestCase):
    def first_account(self, key: str):
        return self.sign_up(open_key=key, ask_each_time=True)

    def test_the_first_account_is_asked_once_and_signed_in_with_the_same_key(self):
        key = self.keys.issue()

        self.assertEqual(201, self.first_account(key).status_code)
        self.assertEqual(200, self.enter(key).status_code)

        self.assertFalse(User.objects.get().has_usable_password())
        self.assertTrue(site_config.ASK_EACH_TIME)
        self.assertEqual(["ask_each_time"], self.asked)

    def test_no_account_without_a_confirmation(self):
        for confirmation, code in REFUSALS.items():
            with self.subTest(confirmation):
                self.confirmation = confirmation
                self.assertRefused(self.first_account(self.keys.issue()), 409, code)
        self.assertFalse(User.objects.exists())
        self.assertFalse(site_config.ASK_EACH_TIME)

    def test_nobody_is_asked_without_a_key(self):
        self.assertRefused(self.first_account("x"), 400, "password_needed")
        self.assertEqual([], self.asked)

    def test_the_confirmation_is_only_for_that_window(self):
        self.first_account(self.keys.issue())

        self.assertEqual(200, self.enter().status_code)

        self.assertEqual("photos", self.asked[-1])


class EachTimeTest(AskingTestCase):
    def setUp(self):
        super().setUp()
        self.owner = self.make_owner()
        site_config.ASK_EACH_TIME = True

    def test_the_window_shows_nothing_without_a_confirmation(self):
        self.assertEqual(
            {"here": True, "entry": "window", "asks": True}, self.client.get(OWN).json()
        )
        for confirmation, code in REFUSALS.items():
            with self.subTest(confirmation):
                self.confirmation = confirmation
                self.assertRefused(self.enter(), 409, code)

        self.confirmation = "confirmed"
        answer = self.enter()

        self.assertEqual(200, answer.status_code)
        self.assertTrue(self.sees_photos(answer))
        self.assertEqual("", answer.cookies["jwt"]["max-age"])

    def test_a_key_asks_once(self):
        key = self.keys.issue()
        self.confirmation = "cancelled"
        self.enter(key)

        self.assertRefused(self.enter(key), 403, "key_refused")
        self.assertEqual(["photos"], self.asked)

    def test_the_switch_to_other_devices_during_the_question_counts(self):
        def opened_meanwhile(reason: str) -> str:
            self.devices.is_open = True
            return "confirmed"

        self.confirm_owner = opened_meanwhile
        self.start()

        self.assertRefused(self.enter(), 403, "key_refused")

    def test_it_asks_again_after_a_pause(self):
        answer = self.enter()
        self.wait(PAUSE_SECONDS - 60)
        self.assertEqual(200, self.go_on(answer).status_code)
        self.wait(PAUSE_SECONDS - 60)
        self.assertTrue(self.sees_photos(answer))

        self.wait(PAUSE_SECONDS + 1)

        self.assertFalse(self.sees_photos(answer))
        self.assertEqual(401, self.go_on(answer).status_code)

    def test_it_asks_again_after_a_start(self):
        answer = self.enter()
        self.start()

        self.assertFalse(self.sees_photos(answer))
        self.assertEqual(401, self.go_on(answer).status_code)

    def test_a_first_password_and_other_devices_need_the_owner_too(self):
        mine = self.signed_in(self.enter())
        self.confirmation = "cancelled"

        self.assertRefused(
            mine.patch(
                f"/api/user/{self.owner.pk}/", {"password": PASSWORD}, format="json"
            ),
            409,
            "not_confirmed",
        )
        self.assertRefused(
            mine.post(DEVICES, {"allow": True, "password": PASSWORD}, format="json"),
            409,
            "not_confirmed",
        )
        self.owner.refresh_from_db()
        self.assertFalse(self.owner.has_usable_password())
        self.assertEqual(["first_password", "other_devices"], self.asked[-2:])

    def change(self, client, **values):
        return client.patch(f"/api/user/{self.owner.pk}/", values, format="json")

    def test_the_question_says_what_changes(self):
        mine = self.signed_in(self.enter())

        self.assertEqual(200, self.change(mine, email="heinz@example.com").status_code)
        self.assertEqual("email", self.asked[-1])
        self.assertEqual(
            200,
            self.change(mine, email="h@example.com", password=PASSWORD).status_code,
        )
        self.assertEqual("first_password", self.asked[-1])

    def test_a_password_that_is_missing_is_said_before_the_question(self):
        mine = self.signed_in(self.enter())
        asked = list(self.asked)

        self.assertRefused(
            mine.post(DEVICES, {"allow": True}, format="json"), 409, "password_first"
        )
        self.assertEqual(asked, self.asked)

    def test_a_password_ends_it(self):
        mine = self.signed_in(self.enter())
        mine.post(DEVICES, {"allow": True, "password": PASSWORD}, format="json")
        answer = self.client.post(
            OBTAIN, {"username": "heinz", "password": PASSWORD}, format="json"
        )
        self.start()

        self.assertTrue(self.sees_photos(answer))
        self.assertFalse(self.client.get(OWN).json()["asks"])
        self.assertRefused(self.ask(self.signed_in(answer), True), 409, "has_password")

    def test_a_single_sign_on_is_not_asked(self):
        answer = self.enter()
        SocialAccount.objects.create(user=self.owner, provider="keycloak", uid="1")
        self.start()

        self.assertTrue(self.sees_photos(answer))


class ChangeTest(AskingTestCase):
    def setUp(self):
        super().setUp()
        self.make_owner()
        self.other_window = self.enter()
        self.wait(PAUSE_SECONDS + 1)
        self.mine = self.enter()

    def test_turning_it_on_asks_at_once_and_ends_the_other_windows(self):
        for confirmation, code in REFUSALS.items():
            self.confirmation = confirmation
            self.assertRefused(self.ask(self.signed_in(self.mine), True), 409, code)
        self.assertFalse(self.client.get(OWN).json()["asks"])

        self.confirmation = "confirmed"
        answer = self.ask(self.signed_in(self.mine), True)

        self.assertEqual(204, answer.status_code)
        self.assertTrue(self.client.get(OWN).json()["asks"])
        self.assertTrue(self.sees_photos(self.mine))
        self.assertFalse(self.sees_photos(self.other_window))

    def test_turning_it_off_asks_as_well(self):
        mine = self.signed_in(self.mine)
        self.ask(mine, True)
        self.confirmation = "cancelled"
        self.assertRefused(self.ask(mine, False), 409, "not_confirmed")
        self.assertTrue(site_config.ASK_EACH_TIME)

        self.confirmation = "confirmed"
        self.assertEqual(204, self.ask(mine, False).status_code)

        self.assertFalse(site_config.ASK_EACH_TIME)
        self.assertEqual("stop_asking", self.asked[-1])

    def test_nothing_to_change_asks_nobody(self):
        self.assertEqual(204, self.ask(self.signed_in(self.mine), False).status_code)
        self.assertEqual([], self.asked)

    def test_only_the_owner_on_this_computer(self):
        mine = self.signed_in(self.mine)
        self.assertRefused(
            mine.post(ASKING, {"ask": True}, format="json", REMOTE_ADDR="192.168.1.30"),
            403,
            "not_this_computer",
        )
        self.assertEqual(401, self.ask(self.client, True).status_code)
        create_test_user(username="anna", password=PASSWORD)
        self.assertRefused(self.ask(mine, True), 409, "has_password")
        self.assertEqual([], self.asked)


class PresenceTest(AskingTestCase):
    def test_a_clock_that_goes_back_asks_again(self):
        now = [1000.0]
        presence = Presence(lambda: now[0])
        presence.begin("a")
        now[0] = 900.0

        self.assertFalse(presence.goes_on("a"))
