import base64
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from unittest.mock import patch

from constance.test import override_config
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection, transaction
from django.test import Client, TestCase, TransactionTestCase
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.request import Request
from rest_framework.test import APIClient, APIRequestFactory
from rest_framework_simplejwt.tokens import AccessToken

from api.accounts.adapters import SSOSocialAccountAdapter
from api.accounts.authentication import ThrottledBasicAuthentication
from api.accounts.signup_lock import hold_signups
from api.accounts.throttling import BasicAuthFailureThrottle
from api.models import User
from api.tests.users_and_auth.test_library_folders_lock_postgres import (
    WAIT_SECONDS,
    in_thread,
    wait_for_a_blocked_session,
)
from api.tests.users_and_auth.test_oidc_sso_login import (
    _make_social_app,
    _make_social_login,
    _request,
)
from api.tests.users_and_auth.test_user_management_commands import admin_password_env
from api.tests.utils import create_test_user

PASSWORD = "carols password"


def details(username: str) -> dict[str, str]:
    return {
        "username": username,
        "password": "another password",
        "email": "another@example.com",
        "first_name": "An",
        "last_name": "Other",
    }


def token_sign_in(username: str, password: str) -> int | None:
    response = APIClient().post(
        "/api/auth/token/obtain/",
        {"username": username, "password": password},
        format="json",
    )
    if response.status_code != 200:
        return None
    return int(AccessToken(response.json()["access"])["user_id"])


def basic_sign_in(username: str, password: str) -> int | None:
    credentials = base64.b64encode(f"{username}:{password}".encode()).decode()
    request = APIRequestFactory().get("/", HTTP_AUTHORIZATION=f"Basic {credentials}")
    try:
        result = ThrottledBasicAuthentication().authenticate(Request(request))
    except AuthenticationFailed:
        return None
    return result[0].pk if result else None


def django_admin_sign_in(username: str, password: str) -> int | None:
    client = Client()
    client.post(
        "/api/django-admin/login/", {"username": username, "password": password}
    )
    signed_in = client.session.get("_auth_user_id")
    return int(signed_in) if signed_in else None


SIGN_INS: dict[str, Callable[[str, str], int | None]] = {
    "token": token_sign_in,
    "basic": basic_sign_in,
    "django admin": django_admin_sign_in,
}


class SignInWhateverTheCaseTest(TestCase):
    def assert_signs_in(self, username: str, password: str, user: User | None) -> None:
        expected = user.pk if user else None
        for way, sign_in in SIGN_INS.items():
            with self.subTest(way=way, username=username):
                self.assertEqual(sign_in(username, password), expected)

    def test_one_account_with_capitals(self):
        carol = create_test_user(username="Carol", password=PASSWORD, is_admin=True)

        for typed in ("Carol", "carol", "CAROL"):
            self.assert_signs_in(typed, PASSWORD, carol)
        self.assert_signs_in("carol", "wrong", None)

    def test_two_accounts_are_told_apart_by_their_password(self):
        older = create_test_user(username="Carol", password=PASSWORD, is_admin=True)
        newer = create_test_user(username="carol", password="other", is_admin=True)

        for typed in ("Carol", "carol", "CAROL"):
            self.assert_signs_in(typed, PASSWORD, older)
            self.assert_signs_in(typed, "other", newer)
            self.assert_signs_in(typed, "wrong", None)

    def test_two_accounts_with_one_password_are_told_apart_by_the_exact_name(self):
        older = create_test_user(username="Carol", password=PASSWORD, is_admin=True)
        newer = create_test_user(username="carol", password=PASSWORD, is_admin=True)

        self.assert_signs_in("Carol", PASSWORD, older)
        self.assert_signs_in("carol", PASSWORD, newer)

    def test_without_an_exact_name_the_lower_case_one_then_the_oldest_is_first(self):
        oldest = create_test_user(username="CaROL", password=PASSWORD, is_admin=True)
        create_test_user(username="CAROL", password=PASSWORD, is_admin=True)
        self.assert_signs_in("cArol", PASSWORD, oldest)

        lower = create_test_user(username="carol", password=PASSWORD, is_admin=True)
        self.assert_signs_in("cArol", PASSWORD, lower)

    def test_a_deactivated_account_is_skipped(self):
        create_test_user(
            username="carol", password=PASSWORD, is_admin=True, is_active=False
        )
        self.assert_signs_in("carol", PASSWORD, None)

        older = create_test_user(username="Carol", password=PASSWORD, is_admin=True)
        self.assert_signs_in("carol", PASSWORD, older)

    def test_letters_outside_ascii(self):
        user = create_test_user(username="Jürgen", password=PASSWORD, is_admin=True)
        other = create_test_user(username="Ärla", password=PASSWORD, is_admin=True)

        for typed in ("Jürgen", "jürgen", "JÜRGEN", "Ju\u0308rgen"):
            self.assert_signs_in(typed, PASSWORD, user)
        self.assert_signs_in("ärla", PASSWORD, other)
        self.assert_signs_in("arla", PASSWORD, None)

    def test_every_spelling_of_a_name_shares_one_budget(self):
        keys = {
            BasicAuthFailureThrottle(Request(APIRequestFactory().get("/")), typed).key
            for typed in ("Jürgen", "jürgen", "JU\u0308RGEN", "\uff2a\xfcrgen")
        }
        self.assertEqual(len(keys), 1)

    def test_a_very_long_name_is_nobody(self):
        self.assert_signs_in("\xbd" * 5000, PASSWORD, None)


class NameThatDiffersInCaseTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = create_test_user(username="boss", is_admin=True)
        self.carol = create_test_user(username="Carol", password=PASSWORD)

    def assert_refused(self, response) -> None:
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["errors"][0]["field"], "username")
        self.assertIn("already exists", str(response.json()))
        self.assertEqual(response.json()["errors"][0]["code"], "unique")

    @contextmanager
    def taken_while_waiting(self, module: str, username: str) -> Iterator[None]:
        with patch(
            f"{module}.hold_signups",
            side_effect=lambda: create_test_user(username=username),
        ):
            yield

    @override_config(ALLOW_REGISTRATION=True)
    def test_sign_up(self):
        self.assert_refused(
            self.client.post("/api/user/", details("carol"), format="json")
        )
        self.assertEqual(token_sign_in("carol", PASSWORD), self.carol.pk)

    @override_config(ALLOW_REGISTRATION=True)
    def test_sign_up_with_letters_outside_ascii(self):
        create_test_user(username="Jürgen")
        for typed in ("jürgen", "JÜRGEN"):
            self.assert_refused(
                self.client.post("/api/user/", details(typed), format="json")
            )

    @override_config(ALLOW_REGISTRATION=True)
    def test_sign_up_stores_lower_case_and_signs_in_as_typed(self):
        response = self.client.post("/api/user/", details("Dave"), format="json")

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["username"], "dave")
        dave = User.objects.get(username="dave")
        for sign_in in (token_sign_in, basic_sign_in):
            self.assertEqual(sign_in("Dave", "another password"), dave.pk)

    @override_config(ALLOW_REGISTRATION=True)
    def test_sign_up_with_a_name_that_grows_too_long(self):
        response = self.client.post(
            "/api/user/", details("\ufb03" * 150), format="json"
        )
        self.assertEqual(response.status_code, 400, response.content)

    def test_an_admin_adds_a_user(self):
        self.client.force_authenticate(self.admin)

        self.assert_refused(
            self.client.post("/api/user/", details("CAROL"), format="json")
        )
        added = self.client.post("/api/user/", details("Dave"), format="json")
        self.assertEqual(added.status_code, 201, added.content)
        self.assertEqual(added.json()["username"], "dave")

    def test_an_admin_adds_a_name_taken_while_waiting(self):
        self.client.force_authenticate(self.admin)
        with self.taken_while_waiting("api.serializers.user", "Dave"):
            response = self.client.post("/api/user/", details("dave"), format="json")
        self.assert_refused(response)

    def rename(self, user: User, username: str, **fields: str):
        self.client.force_authenticate(self.admin)
        return self.client.patch(
            f"/api/manage/user/{user.pk}/",
            {"username": username, **fields},
            format="json",
        )

    def test_an_admin_renames_to_a_taken_name(self):
        erin = create_test_user(username="erin")

        self.assert_refused(self.rename(erin, "carol"))
        self.assertEqual(User.objects.get(pk=erin.pk).username, "erin")

    def test_an_admin_renames_to_a_name_taken_while_waiting(self):
        erin = create_test_user(username="erin")
        with self.taken_while_waiting("api.serializers.user", "Dave"):
            response = self.rename(erin, "dave")
        self.assert_refused(response)

    def test_an_admin_renames_to_the_same_name_in_another_case(self):
        for typed in ("carol", "CAROL"):
            response = self.rename(self.carol, typed)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json()["username"], "carol")
            self.assertEqual(token_sign_in("Carol", PASSWORD), self.carol.pk)

    def test_saving_a_user_does_not_rename_them(self):
        create_test_user(username="carol", password="other")

        response = self.rename(self.carol, "Carol", first_name="Caroline")

        self.assertEqual(response.status_code, 200, response.content)
        self.carol.refresh_from_db()
        self.assertEqual(
            (self.carol.username, self.carol.first_name), ("Carol", "Caroline")
        )

    def test_one_of_two_accounts_can_be_renamed_apart(self):
        create_test_user(username="carol", password="other")

        self.assert_refused(self.rename(self.carol, "carol"))
        self.assertEqual(self.rename(self.carol, "Caroline").status_code, 200)
        self.assertEqual(token_sign_in("caroline", PASSWORD), self.carol.pk)

    def test_a_user_cannot_rename_themselves(self):
        self.client.force_authenticate(self.carol)
        self.client.patch(
            f"/api/user/{self.carol.pk}/", {"username": "boss2"}, format="json"
        )
        self.assertEqual(User.objects.get(pk=self.carol.pk).username, "Carol")

    def django_admin_rename(self, user: User, username: str) -> int:
        client = Client()
        client.force_login(self.admin)
        url = f"/api/django-admin/api/user/{user.pk}/change/"
        form = client.get(url).context["adminform"].form
        values = {name: form[name].value() for name in form.fields if name != "avatar"}
        data = {
            name: value
            for name, value in values.items()
            if value is not None and value is not False
        }
        for name in ("last_login", "date_joined"):
            if value := data.pop(name, None):
                data[f"{name}_0"] = value.strftime("%Y-%m-%d")
                data[f"{name}_1"] = value.strftime("%H:%M:%S")
        return client.post(url, {**data, "username": username}).status_code

    def test_the_django_admin(self):
        erin = create_test_user(username="erin")

        self.assertEqual(self.django_admin_rename(erin, "CAROL"), 200)
        self.assertEqual(User.objects.get(pk=erin.pk).username, "erin")
        self.assertEqual(self.django_admin_rename(erin, "Erika"), 302)
        self.assertEqual(User.objects.get(pk=erin.pk).username, "erika")
        self.assertEqual(self.django_admin_rename(self.carol, "Carol"), 302)
        self.assertEqual(User.objects.get(pk=self.carol.pk).username, "Carol")
        self.assertEqual(self.django_admin_rename(self.carol, "carol"), 302)
        self.assertEqual(User.objects.get(pk=self.carol.pk).username, "carol")


class FirstSetupTest(TestCase):
    def test_the_first_admin_signs_in_as_typed(self):
        response = APIClient().post("/api/user/", details("Admin"), format="json")

        self.assertEqual(response.status_code, 201, response.content)
        admin = User.objects.get(username="admin")
        self.assertTrue(admin.is_superuser)
        self.assertEqual(token_sign_in("Admin", "another password"), admin.pk)

    def test_a_leftover_with_capitals_is_taken_over(self):
        leftover = create_test_user(username="Admin")
        User.objects.filter(pk=leftover.pk).update(password="plain text")

        response = APIClient().post("/api/user/", details("admin"), format="json")

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(User.objects.get().pk, leftover.pk)
        self.assertEqual(User.objects.get().username, "admin")


class CommandTest(TestCase):
    def test_createadmin_changes_the_admin_not_a_newer_account(self):
        admin = create_test_user(username="Admin", password="old", is_admin=True)
        other = create_test_user(username="admin", password="other")

        with admin_password_env("new-secret-pw"):
            call_command("createadmin", "-u", "Admin", "")

        admin.refresh_from_db()
        other.refresh_from_db()
        self.assertTrue(admin.check_password("new-secret-pw"))
        self.assertTrue(other.check_password("other"))

    def test_createadmin_does_not_add_a_second_account(self):
        create_test_user(username="Jürgen")
        with admin_password_env("pw"), self.assertRaises(CommandError):
            call_command("createadmin", "JÜRGEN", "")
        self.assertEqual(User.objects.count(), 1)

    def test_createadmin_update_with_both_superusers_changes_the_typed_one(self):
        upper = create_test_user(username="Anna", password=PASSWORD, is_admin=True)
        lower = create_test_user(username="anna", password=PASSWORD, is_admin=True)

        with admin_password_env("new"):
            call_command("createadmin", "-u", "Anna", "")

        upper.refresh_from_db()
        lower.refresh_from_db()
        self.assertTrue(upper.check_password("new"))
        self.assertTrue(lower.check_password(PASSWORD))

        with admin_password_env("newer"):
            call_command("createadmin", "-u", "anna", "")

        upper.refresh_from_db()
        lower.refresh_from_db()
        self.assertTrue(lower.check_password("newer"))
        self.assertTrue(upper.check_password("new"))

    def test_createuser_finds_an_account_with_capitals(self):
        carol = create_test_user(username="Carol", password=PASSWORD)
        arguments = ("createuser", "carol", "c@example.com", "--password", "new")

        with self.assertRaises(CommandError):
            call_command(*arguments)
        call_command(*arguments, "--update")

        self.assertEqual(User.objects.count(), 1)
        self.assertEqual(token_sign_in("carol", "new"), carol.pk)

    def test_createuser_update_with_both_accounts_changes_the_typed_one(self):
        upper = create_test_user(username="Carol", password=PASSWORD)
        lower = create_test_user(username="carol", password=PASSWORD)

        call_command(
            "createuser", "Carol", "c@example.com", "--password", "new", "--update"
        )

        upper.refresh_from_db()
        lower.refresh_from_db()
        self.assertTrue(upper.check_password("new"))
        self.assertTrue(lower.check_password(PASSWORD))

        call_command(
            "createuser", "carol", "c@example.com", "--password", "newer", "--update"
        )

        upper.refresh_from_db()
        lower.refresh_from_db()
        self.assertTrue(lower.check_password("newer"))
        self.assertTrue(upper.check_password("new"))

    def test_createuser_still_stores_a_new_name_in_lower_case(self):
        call_command("createuser", "Erin", "e@example.com", "--password", "pw")

        self.assertEqual(
            list(User.objects.values_list("username", flat=True)), ["erin"]
        )

    def test_a_name_taken_while_the_command_waits(self):
        for command in ("createadmin", "createuser"):
            with (
                self.subTest(command=command),
                patch(
                    f"api.management.commands.{command}.hold_signups",
                    side_effect=lambda: create_test_user(username="Dave"),
                ),
                self.assertRaises(CommandError),
            ):
                call_command(command, "dave", "d@example.com")
            User.objects.filter(username="Dave").delete()


class SingleSignOnTest(TestCase):
    def setUp(self):
        _make_social_app()
        self.carol = create_test_user(
            username="Carol", password=PASSWORD, email="carol@example.com"
        )

    def provision(
        self, username: str, first_name: str = "", uid: str = "idp-1"
    ) -> User:
        sociallogin = _make_social_login(email=f"{uid}@example.com", uid=uid)
        sociallogin.user = User(
            username=username, first_name=first_name, email=f"{uid}@example.com"
        )
        return SSOSocialAccountAdapter().save_user(_request(), sociallogin)

    def test_a_name_in_another_case_gets_an_account_of_its_own(self):
        for number, name in enumerate(("carol", "CAROL", "Carol")):
            user = self.provision(name, first_name="Carol", uid=f"idp-{number}")

            self.assertNotEqual(user.pk, self.carol.pk)
            self.assertNotEqual(user.username.lower(), "carol")
            self.assertEqual(user.username, user.username.lower())
        self.assertFalse(self.carol.socialaccount_set.exists())
        self.assertEqual(token_sign_in("carol", PASSWORD), self.carol.pk)

    def test_letters_outside_ascii(self):
        create_test_user(username="Jürgen")
        self.assertNotEqual(self.provision("jürgen").username, "jürgen")

    def test_a_free_name_is_stored_in_lower_case(self):
        self.assertEqual(self.provision("Dave").username, "dave")

    def test_a_name_taken_while_waiting(self):
        with patch(
            "api.accounts.adapters.hold_signups",
            side_effect=lambda: create_test_user(username="Dave"),
        ):
            user = self.provision("dave")
        self.assertNotEqual(user.username, "dave")


class NameTakenMeanwhilePostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the sign-up lock is a PostgreSQL advisory lock")
        self.admin = create_test_user(username="boss", is_admin=True)
        self.erin = create_test_user(username="erin")

    def while_dave_signs_up(self, work: Callable[[], object]) -> object:
        holding, release = threading.Event(), threading.Event()

        def sign_dave_up() -> None:
            with transaction.atomic():
                hold_signups()
                create_test_user(username="Dave")
                holding.set()
                release.wait(WAIT_SECONDS)

        holder, _ = in_thread(sign_dave_up)
        try:
            self.assertTrue(holding.wait(WAIT_SECONDS))
            waiter, outcome = in_thread(work)
            blocked = wait_for_a_blocked_session()
        finally:
            release.set()
            holder.join()
        waiter.join()
        self.assertTrue(blocked)
        self.assertEqual(User.objects.filter(username__iexact="dave").count(), 1)
        return outcome["value"]

    def as_admin(self) -> APIClient:
        client = APIClient()
        client.force_authenticate(self.admin)
        return client

    def test_an_admin_adds_the_same_name(self):
        response = self.while_dave_signs_up(
            lambda: self.as_admin().post("/api/user/", details("dave"), format="json")
        )
        self.assertEqual(response.status_code, 400)

    def test_an_admin_renames_to_the_same_name(self):
        response = self.while_dave_signs_up(
            lambda: self.as_admin().patch(
                f"/api/manage/user/{self.erin.pk}/", {"username": "dave"}, format="json"
            )
        )
        self.assertEqual(response.status_code, 400)

    def test_someone_else_signs_up_with_the_same_name(self):
        with override_config(ALLOW_REGISTRATION=True):
            response = self.while_dave_signs_up(
                lambda: APIClient().post("/api/user/", details("dave"), format="json")
            )
        self.assertEqual(response.status_code, 400)

    def test_createuser_with_the_same_name(self):
        def create() -> str:
            try:
                call_command("createuser", "dave", "d@example.com")
            except CommandError as error:
                return str(error)
            return "created"

        self.assertEqual(
            self.while_dave_signs_up(create), "Specified user already exists"
        )
