from base64 import b64encode
from unittest.mock import patch

from constance.test import override_config
from django.contrib.auth.hashers import MD5PasswordHasher
from django.core.cache import cache
from django.test import Client, SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient, APIRequestFactory
from rest_framework.throttling import SimpleRateThrottle
from rest_framework_simplejwt.tokens import AccessToken

from api.accounts.sign_in_backend import AnyCaseUsernameBackend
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
        with patch("api.serializers.user.username_for") as made:
            response = sign_up(username="opa", first_name="Heinz", last_name="Müller")

        made.assert_not_called()

        self.assertEqual("opa", response.json()["username"])


class SignInWithTheNameTest(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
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

    def test_the_password_decides_between_two_people_of_one_name(self):
        create_test_user(
            username="opa", first_name="Heinz", last_name="Müller", password="other"
        )

        self.assertEqual("heinz", signed_in_as("Heinz Müller"))
        self.assertEqual("opa", signed_in_as("Heinz Müller", "other"))
        self.assertIsNone(signed_in_as("Heinz Müller", "wrong"))

    def test_the_same_name_and_password_sign_in_nobody(self):
        create_test_user(
            username="opa", first_name="Heinz", last_name="Müller", password=PASSWORD
        )

        self.assertIsNone(signed_in_as("Heinz Müller"))
        self.assertEqual("heinz", signed_in_as("heinz"))
        self.assertEqual("opa", signed_in_as("opa"))

    def test_more_than_two_people_of_one_name_use_the_username(self):
        for username in ("opa", "onkel"):
            create_test_user(
                username=username, first_name="Heinz", last_name="Müller", password="x"
            )

        self.assertIsNone(signed_in_as("Heinz Müller"))
        self.assertEqual("heinz", signed_in_as("heinz"))

    @override_settings(
        PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"]
    )
    def test_a_refused_sign_in_always_checks_as_many_passwords(self):
        create_test_user(username="mara", first_name="Mara", last_name="B")
        create_test_user(username="opa", first_name="Anna", last_name="A", password="x")
        create_test_user(username="oma", first_name="Anna", last_name="A", password="y")
        for typed in ("mara", "Mara B", "Anna A", "nobody", "No Body"):
            with (
                self.subTest(typed),
                patch.object(MD5PasswordHasher, "encode", autospec=True) as encode,
            ):
                encode.return_value = "md5$salt$wrong"
                AnyCaseUsernameBackend().authenticate(None, typed, "wrong")
                self.assertEqual(2, encode.call_count)

    def test_a_username_wins_over_the_name_of_somebody_else(self):
        create_test_user(username="mara", first_name="Anna", password="other")
        create_test_user(username="anna", first_name="Anna Lena", password="third")

        self.assertEqual("anna", signed_in_as("Anna", "third"))
        self.assertIsNone(signed_in_as("Anna", "other"))

    def test_a_disabled_account_is_not_found_by_name(self):
        User.objects.update(is_active=False)

        self.assertIsNone(signed_in_as("Heinz Müller"))

    def test_a_character_no_name_can_have_is_refused(self):
        with self.assertNumQueries(0):
            answer = APIClient().post(
                "/api/auth/token/obtain/",
                {"username": "a\0b", "password": PASSWORD},
                format="json",
            )
            self.assertEqual(400, answer.status_code)
            self.assertIsNone(
                AnyCaseUsernameBackend().authenticate(None, "a\0b", PASSWORD)
            )


class SignInAttemptsTest(SimpleTestCase):
    def counted_as(self, *typed: str) -> set[str]:
        throttle, request = AuthRateThrottle(), APIRequestFactory().get("/")
        return {account_ident(throttle, request, name) for name in typed}

    def test_the_name_and_the_username_share_the_attempts_without_an_account(self):
        self.assertEqual(1, len(self.counted_as("heinz", "Heinz Müller")))
        self.assertEqual(1, len(self.counted_as("anna", "Anna Schmidt")))
        self.assertEqual(2, len(self.counted_as("anna", "mara")))

    def test_other_spellings_give_no_more_attempts(self):
        spellings = [
            "heinz.mueller",
            "HEINZ.mueller",
            " heinz.mueller ",
            "ｈｅｉｎｚ.mueller",
            "Heinz Müller",
            "heinz müller",
            "HEINZ  MÜLLER",
            "Heinz\u00a0Müller",
            "\tHeinz\u2003Müller\n",
            "Heinz Mu\u0308ller",
            "ℋeinz Müller",
            "Ⓗeinz" + " " * 200 + "Müller",
        ]

        self.assertEqual(2, len(self.counted_as(*spellings)))


class SharedNameAttemptsTest(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        rates = patch.dict(SimpleRateThrottle.THROTTLE_RATES, {"auth": "3/minute"})
        rates.start()
        self.addCleanup(rates.stop)
        for username, password in (("heinz", "one"), ("opa", "two")):
            create_test_user(
                username=username, first_name="Heinz", last_name="M", password=password
            )

    def attempts_until_refused(self, typed: str, password: str) -> int:
        credentials = b64encode(f"{typed}:{password}".encode()).decode()
        client = APIClient(HTTP_AUTHORIZATION=f"Basic {credentials}")
        for attempt in range(5):
            answer = client.get("/api/photos/")
            if answer.status_code == 429:
                return attempt
            self.assertEqual(200, answer.status_code)
        return 5

    def test_a_shared_name_is_no_way_to_try_the_other_password_without_end(self):
        self.assertEqual(3, self.attempts_until_refused("Heinz M", "two"))

    def test_the_username_is_not_limited(self):
        self.assertEqual(5, self.attempts_until_refused("opa", "two"))

    def test_the_django_admin_counts_a_shared_name_too(self):
        User.objects.update(is_staff=True)
        answers = [
            Client().post(
                "/api/django-admin/login/",
                {"username": "Heinz M", "password": password},
            )
            for password in ("two", "", "two", "two", "two")
        ]

        self.assertEqual([302, 200, 302, 302, 200], [a.status_code for a in answers])
        self.assertContains(answers[-1], "Too many failed sign-ins")
