from constance.test import override_config
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient, APIRequestFactory
from rest_framework_simplejwt.tokens import AccessToken

from api.accounts.throttling import AuthRateThrottle, account_ident
from api.accounts.usernames import new_username, username_for
from api.models import User
from api.tests.utils import create_test_user

PASSWORD = "correct horse"


def sign_up(**fields: str):
    return APIClient().post("/api/user/", {"password": PASSWORD, **fields})


def signed_in_as(typed: str, password: str = PASSWORD) -> str | None:
    response = APIClient().post(
        "/api/auth/token/obtain/", {"username": typed, "password": password}
    )
    if response.status_code != 200:
        return None
    return User.objects.get(
        pk=AccessToken(response.json()["access"])["user_id"]
    ).username


class UsernameForNameTest(SimpleTestCase):
    def test_a_name_becomes_a_sign_in_name(self):
        names = {
            "Heinz": "heinz",
            "Heinz Müller": "heinz",
            "  heinz   müller ": "heinz",
            "Dr. Heinz Müller": "heinz",
            "Jürgen Groß": "juergen",
            "Jürgen": "juergen",
            "Zoë O'Brien": "zoe",
            "O'Brien": "obrien",
            "Anne-Marie Weiß": "anne-marie",
            "Łukasz": "łukasz",
            "Наташа Иванова": "наташа",
            "写真": "写真",
            "@@@": "user",
            "🙂 Heinz": "heinz",
            "Dr.": "dr",
        }
        for name, expected in names.items():
            with self.subTest(name):
                username = username_for(name, lambda _: True)
                self.assertEqual(expected, username)
                self.assertEqual(username, new_username(username))

    def test_a_taken_one_gets_the_last_name_and_then_a_number(self):
        taken = {"heinz", "heinz.mueller", "heinz2"}

        self.assertEqual(
            "heinz.mueller",
            username_for("Heinz Müller", lambda name: name != "heinz"),
        )
        self.assertEqual(
            "heinz3", username_for("Heinz Müller", lambda name: name not in taken)
        )

    def test_a_long_name_still_fits(self):
        username = username_for("a" * 400, lambda name: name.endswith("2"))

        self.assertEqual("a" * 149 + "2", username)

    def test_the_placeholder_for_deleted_accounts_stays_free(self):
        self.assertEqual("deleted2", username_for("Deleted", lambda _: True))


class SignUpByNameTest(TestCase):
    def test_a_name_and_a_password_are_enough(self):
        response = sign_up(first_name="Heinz", last_name="Müller")

        self.assertEqual(201, response.status_code, response.content)
        self.assertEqual("heinz", response.json()["username"])
        user = User.objects.get()
        self.assertEqual(
            ("Heinz", "Müller", "", True),
            (user.first_name, user.last_name, user.email, user.is_superuser),
        )

    def test_one_word_is_enough(self):
        self.assertEqual("heinz", sign_up(first_name="Heinz").json()["username"])

    def test_the_next_heinz_gets_another_one(self):
        sign_up(first_name="Heinz", last_name="Müller")
        with override_config(ALLOW_REGISTRATION=True):
            second = sign_up(first_name="Heinz", last_name="Schmidt")

        self.assertEqual("heinz.schmidt", second.json()["username"])

    def test_no_name_at_all_is_refused(self):
        for fields in ({}, {"first_name": ""}, {"first_name": "  "}):
            with self.subTest(fields):
                response = sign_up(**fields)
                self.assertEqual(400, response.status_code)
                self.assertEqual("first_name", response.json()["errors"][0]["field"])
        self.assertFalse(User.objects.exists())

    def test_a_chosen_username_still_counts(self):
        response = sign_up(username="opa", first_name="Heinz", last_name="Müller")

        self.assertEqual("opa", response.json()["username"])


class SignInWithTheNameTest(TestCase):
    def setUp(self):
        sign_up(first_name="Heinz", last_name="Müller")

    def test_the_typed_name_and_the_username_both_work(self):
        for typed in (
            "heinz",
            "Heinz",
            "Heinz Müller",
            "heinz  müller",
            "HEINZ MÜLLER",
        ):
            with self.subTest(typed):
                self.assertEqual("heinz", signed_in_as(typed))

    def test_the_password_still_has_to_be_right(self):
        self.assertIsNone(signed_in_as("Heinz Müller", "wrong"))

    def test_parts_of_the_name_do_not_count(self):
        self.assertIsNone(signed_in_as("Müller"))
        self.assertIsNone(signed_in_as(" "))

    def test_a_name_two_people_have_signs_in_nobody(self):
        create_test_user(
            username="opa", first_name="Heinz", last_name="Müller", password="other"
        )

        self.assertIsNone(signed_in_as("Heinz Müller"))
        self.assertIsNone(signed_in_as("Heinz Müller", "other"))
        self.assertEqual("heinz", signed_in_as("heinz"))

    def test_a_username_wins_over_the_name_of_somebody_else(self):
        create_test_user(username="mara", first_name="Anna", password="other")
        create_test_user(username="anna", first_name="Anna Lena", password="third")

        self.assertEqual("anna", signed_in_as("Anna", "third"))
        self.assertIsNone(signed_in_as("Anna", "other"))

    def test_a_disabled_account_is_not_found_by_name(self):
        User.objects.update(is_active=False)

        self.assertIsNone(signed_in_as("Heinz Müller"))

    def test_both_spellings_share_the_attempts(self):
        throttle, request = AuthRateThrottle(), APIRequestFactory().get("/")
        heinz, typed, mara = (
            account_ident(throttle, request, name)
            for name in ("heinz", " Heinz Müller ", "mara")
        )

        self.assertEqual(heinz, typed)
        self.assertNotEqual(heinz, mara)
