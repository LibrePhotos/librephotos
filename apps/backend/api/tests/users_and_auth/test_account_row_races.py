import datetime
import importlib
import os
import time
from unittest import mock

from allauth.account.models import EmailAddress
from allauth.core.exceptions import ImmediateHttpResponse
from allauth.socialaccount.models import SocialAccount, SocialLogin
from constance.test import override_config
from django.apps import apps as django_apps
from django.contrib import admin
from django.contrib.auth.models import Group
from django.contrib.auth.tokens import default_token_generator
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection
from django.test import RequestFactory, TestCase
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.exceptions import AuthenticationFailed as DRFAuthenticationFailed
from rest_framework.request import Request
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle
from rest_framework_simplejwt import serializers as simplejwt_serializers
from rest_framework_simplejwt import tokens as simplejwt_tokens
from rest_framework_simplejwt.tokens import RefreshToken

import api.accounts.adapters as adapters
import api.serializers.user as user_serializers
import api.views.password_reset as password_reset
from api.accounts.adapters import SSOSocialAccountAdapter
from api.accounts.authentication import JWTCookieAuthentication
from api.accounts.tokens import session_token_for
from api.models import User
from api.serializers.user import UserSerializer
from api.tests.users_and_auth.test_oidc_sso_login import (
    _bounce_reason,
    _configure_email,
    _make_social_app,
    _make_social_login,
    _request,
)
from api.tests.utils import create_test_user

CONFIRM_URL = "/api/auth/password/reset/confirm/"
REFRESH_URL = "/api/auth/token/refresh/"


def reset_link(user: User) -> tuple[str, str]:
    return (
        urlsafe_base64_encode(force_bytes(user.pk)),
        default_token_generator.make_token(user),
    )


def refresh_status(token: RefreshToken) -> int:
    return (
        APIClient()
        .post(REFRESH_URL, {"refresh": str(token)}, format="json")
        .status_code
    )


def client_for(user: User) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


OBTAIN_URL = "/api/auth/token/obtain/"
CURRENT = "current-password-1"


def sign_in(user: User, password: str) -> str:
    response = APIClient().post(
        OBTAIN_URL, {"username": user.username, "password": password}, format="json"
    )
    assert response.status_code == 200, response.content
    return response.json()["refresh"]


def refresh_raw_status(raw: str) -> int:
    return APIClient().post(REFRESH_URL, {"refresh": raw}, format="json").status_code


def admin_sets_email(user: User, email: str) -> User:
    client_for(create_test_user(is_admin=True)).patch(
        f"/api/manage/user/{user.pk}/", {"email": email}, format="json"
    )
    return User.objects.get(pk=user.pk)


class PasswordChangeEndsSessionsTest(TestCase):
    def setUp(self):
        cache.clear()

    def test_a_reset_ends_every_session(self):
        user = create_test_user(email="r@example.com", password="oldpassword123")
        sessions = [RefreshToken.for_user(user), RefreshToken.for_user(user)]
        uid, token = reset_link(user)

        response = APIClient().post(
            CONFIRM_URL,
            {"uid": uid, "token": token, "new_password": "Brand-new-pass-42"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual([refresh_status(s) for s in sessions], [401, 401])

    def test_a_self_change_ends_every_old_session_and_hands_this_browser_a_new_one(
        self,
    ):
        user = create_test_user(password="oldpassword123")
        this_session = sign_in(user, "oldpassword123")
        stolen_copy = this_session
        other_session = sign_in(user, "oldpassword123")
        client = client_for(user)
        client.cookies["refresh"] = this_session

        response = client.patch(
            f"/api/user/{user.pk}/",
            {"password": "fresh-secret-99", "current_password": "oldpassword123"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(User.objects.get(pk=user.pk).check_password("fresh-secret-99"))
        self.assertEqual(refresh_raw_status(other_session), 401)
        self.assertEqual(refresh_raw_status(stolen_copy), 401)
        renewed = response.cookies["refresh"].value
        self.assertNotEqual(renewed, this_session)
        self.assertEqual(refresh_raw_status(renewed), 200)

    def test_setting_the_same_password_again_ends_no_session(self):
        user = create_test_user(password="samepassword123")
        session = sign_in(user, "samepassword123")

        response = client_for(user).patch(
            f"/api/user/{user.pk}/",
            {"password": "samepassword123", "current_password": "samepassword123"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)

        self.assertEqual(refresh_raw_status(session), 200)

    def test_createadmin_update_with_the_unchanged_password_keeps_the_sessions(self):
        admin_user = create_test_user(is_admin=True, password="bootpassword123")
        session = sign_in(admin_user, "bootpassword123")

        with mock.patch.dict(os.environ, {"ADMIN_PASSWORD": "bootpassword123"}):
            call_command("createadmin", "-u", admin_user.username, "")

        self.assertEqual(refresh_raw_status(session), 200)

    def test_createadmin_update_with_a_new_password_ends_the_sessions(self):
        admin_user = create_test_user(is_admin=True, password="bootpassword123")
        session = sign_in(admin_user, "bootpassword123")

        with mock.patch.dict(os.environ, {"ADMIN_PASSWORD": "rotatedpassword123"}):
            call_command("createadmin", "-u", admin_user.username, "")

        self.assertEqual(refresh_raw_status(session), 401)

    def test_a_sign_in_with_the_old_password_racing_a_reset_does_not_survive_it(self):
        user = create_test_user(email="race@example.com", password="oldpassword123")
        uid, token = reset_link(user)
        real_for_user = RefreshToken.for_user.__func__
        reset = {"done": False}

        def reset_lands_meanwhile(cls: type[RefreshToken], user: User) -> RefreshToken:
            if not reset["done"]:
                reset["done"] = True
                APIClient().post(
                    CONFIRM_URL,
                    {"uid": uid, "token": token, "new_password": "Brand-new-pass-42"},
                )
            return real_for_user(cls, user)

        with mock.patch.object(
            RefreshToken, "for_user", classmethod(reset_lands_meanwhile)
        ):
            raced = sign_in(user, "oldpassword123")

        self.assertTrue(reset["done"])
        self.assertEqual(refresh_raw_status(raced), 401)

    def _raced_sign_in(self, user: User, uid: str, token: str) -> dict[str, str]:
        real_for_user = RefreshToken.for_user.__func__
        reset = {"done": False}

        def reset_lands_meanwhile(cls: type[RefreshToken], user: User) -> RefreshToken:
            if not reset["done"]:
                reset["done"] = True
                APIClient().post(
                    CONFIRM_URL,
                    {"uid": uid, "token": token, "new_password": "Brand-new-pass-42"},
                )
            return real_for_user(cls, user)

        with mock.patch.object(
            RefreshToken, "for_user", classmethod(reset_lands_meanwhile)
        ):
            response = APIClient().post(
                OBTAIN_URL,
                {"username": user.username, "password": "oldpassword123"},
                format="json",
            )
        self.assertTrue(reset["done"])
        return response.json()

    def test_an_access_token_from_a_sign_in_racing_a_reset_cannot_take_over(self):
        user = create_test_user(email="race@example.com", password="oldpassword123")
        uid, token = reset_link(user)
        raced = self._raced_sign_in(user, uid, token)
        attacker = APIClient()
        attacker.credentials(HTTP_AUTHORIZATION=f"Bearer {raced['access']}")

        response = attacker.patch(
            f"/api/user/{user.pk}/",
            {"password": "attacker-pass-1", "email": "attacker@evil.example"},
            format="json",
        )

        self.assertEqual(response.status_code, 401)
        row = User.objects.get(pk=user.pk)
        self.assertTrue(row.check_password("Brand-new-pass-42"))
        self.assertEqual(row.email, "race@example.com")

    def test_the_jwt_cookie_of_a_sign_in_racing_a_reset_authenticates_nobody(self):
        user = create_test_user(email="race@example.com", password="oldpassword123")
        uid, token = reset_link(user)
        raced = self._raced_sign_in(user, uid, token)
        request = RequestFactory().get(
            "/", HTTP_AUTHORIZATION=f"Bearer {raced['access']}"
        )

        with self.assertRaises(DRFAuthenticationFailed):
            JWTCookieAuthentication().authenticate_strict(request)

    def test_a_stale_jwt_cookie_on_an_endpoint_open_to_anyone_authenticates_nobody(
        self,
    ):
        user = create_test_user(email="race@example.com", password="oldpassword123")
        uid, token = reset_link(user)
        raced = self._raced_sign_in(user, uid, token)
        request = RequestFactory().get("/")
        request.COOKIES["jwt"] = raced["access"]

        self.assertIsNone(JWTCookieAuthentication().authenticate(Request(request)))

    def test_a_stale_access_token_answers_password_changed_first(self):
        user = create_test_user(email="race@example.com", password="oldpassword123")
        uid, token = reset_link(user)
        raced = self._raced_sign_in(user, uid, token)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {raced['access']}")

        response = client.get(f"/api/user/{user.pk}/")

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["errors"][0]["code"], "password_changed")

    def test_a_refresh_for_an_account_deleted_after_the_check_is_refused(self):
        user = create_test_user(password="oldpassword123")
        session = sign_in(user, "oldpassword123")
        real_check = simplejwt_serializers.TokenRefreshSerializer.validate

        def deleted_meanwhile(
            serializer: simplejwt_serializers.TokenRefreshSerializer,
            attrs: dict[str, object],
        ) -> dict[str, str]:
            User.objects.filter(pk=user.pk).delete()
            return real_check(serializer, attrs)

        with mock.patch.object(
            simplejwt_serializers.TokenRefreshSerializer, "validate", deleted_meanwhile
        ):
            self.assertEqual(refresh_raw_status(session), 401)

    def test_a_refresh_for_a_deleted_account_is_refused(self):
        user = create_test_user(password="oldpassword123")
        session = sign_in(user, "oldpassword123")
        legacy = RefreshToken.for_user(user)
        User.objects.get(pk=user.pk).delete()

        self.assertEqual(refresh_raw_status(session), 401)
        self.assertEqual(refresh_status(legacy), 401)

    def test_a_password_set_outside_the_api_ends_the_sessions(self):
        user = create_test_user(password="oldpassword123")
        session = sign_in(user, "oldpassword123")
        row = User.objects.get(pk=user.pk)
        row.set_password("changed-by-changepassword-1")
        row.save()

        self.assertEqual(refresh_raw_status(session), 401)

    def test_an_admin_change_ends_the_users_sessions(self):
        admin = create_test_user(is_admin=True)
        user = create_test_user(password="oldpassword123")
        session = RefreshToken.for_user(user)

        response = client_for(admin).patch(
            f"/api/manage/user/{user.pk}/",
            {"password": "fresh-secret-99"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(refresh_status(session), 401)

    def test_an_edit_without_a_password_keeps_the_sessions(self):
        user = create_test_user()
        session = RefreshToken.for_user(user)

        client_for(user).patch(
            f"/api/user/{user.pk}/", {"first_name": "Renamed"}, format="json"
        )

        self.assertEqual(refresh_status(session), 200)


class CurrentPasswordTest(TestCase):
    def setUp(self):
        cache.clear()
        self.user = create_test_user(email="me@corp.example", password=CURRENT)

    def _patch(self, data: dict[str, object], as_user: User | None = None) -> int:
        return (
            client_for(as_user or self.user)
            .patch(f"/api/user/{self.user.pk}/", data, format="json")
            .status_code
        )

    def test_a_new_password_needs_the_current_one(self):
        self.assertEqual(self._patch({"password": "new-pass-123"}), 400)
        self.assertEqual(
            self._patch({"password": "new-pass-123", "current_password": "wrong"}), 400
        )
        self.assertTrue(User.objects.get(pk=self.user.pk).check_password(CURRENT))
        self.assertEqual(
            self._patch({"password": "new-pass-123", "current_password": CURRENT}), 200
        )

    def test_a_new_email_needs_the_current_password(self):
        self.assertEqual(self._patch({"email": "new@corp.example"}), 400)
        self.assertEqual(User.objects.get(pk=self.user.pk).email, "me@corp.example")
        self.assertEqual(
            self._patch({"email": "new@corp.example", "current_password": CURRENT}), 200
        )

    def test_other_edits_and_an_unchanged_email_need_none(self):
        self.assertEqual(
            self._patch({"first_name": "Renamed", "email": "me@corp.example"}), 200
        )

    def test_staff_editing_someone_else_need_none(self):
        staff = create_test_user(is_admin=True)

        self.assertEqual(
            self._patch({"password": "set-by-admin-1"}, as_user=staff), 200
        )

    def test_the_admin_editor_refuses_ones_own_password(self):
        admin_user = create_test_user(is_admin=True, password=CURRENT)

        response = client_for(admin_user).patch(
            f"/api/manage/user/{admin_user.pk}/",
            {"password": "new-pass-123"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertTrue(User.objects.get(pk=admin_user.pk).check_password(CURRENT))

    def _limit(self, rates: dict[str, str]) -> None:
        patch = mock.patch.dict(SimpleRateThrottle.THROTTLE_RATES, rates)
        patch.start()
        self.addCleanup(patch.stop)

    def _sign_in_client(self) -> APIClient:
        client = APIClient()
        access = session_token_for(self.user).access_token
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        return client

    def _patch_with(self, client: APIClient, data: dict[str, object]) -> int:
        return client.patch(
            f"/api/user/{self.user.pk}/", data, format="json"
        ).status_code

    def _patch_from(
        self, client: APIClient, data: dict[str, object], address: str
    ) -> int:
        return client.patch(
            f"/api/user/{self.user.pk}/",
            data,
            format="json",
            REMOTE_ADDR=address,
            HTTP_X_FORWARDED_FOR=address,
        ).status_code

    def _sign_in_status(self) -> int:
        return (
            APIClient()
            .post(
                OBTAIN_URL,
                {"username": self.user.username, "password": CURRENT},
                format="json",
            )
            .status_code
        )

    def test_wrong_current_passwords_are_limited_per_sign_in_from_any_address(self):
        self._limit({"current_password": "3/hour"})
        stolen = self._sign_in_client()
        wrong = {"password": "new-pass-123", "current_password": "guess"}

        statuses = [self._patch_from(stolen, wrong, f"203.0.113.{n}") for n in range(4)]
        right = self._patch_from(
            stolen,
            {"password": "new-pass-123", "current_password": CURRENT},
            "198.51.100.7",
        )

        self.assertEqual(statuses, [400, 400, 400, 429])
        self.assertEqual(right, 429)
        self.assertTrue(User.objects.get(pk=self.user.pk).check_password(CURRENT))

    def test_the_owners_other_sign_in_still_changes_the_password(self):
        self._limit(
            {"current_password": "3/hour", "current_password_account": "10/hour"}
        )
        stolen = self._sign_in_client()
        owner = self._sign_in_client()
        wrong = {"password": "thief-pass-1", "current_password": "guess"}

        statuses = [self._patch_with(stolen, wrong) for _ in range(4)]
        change = self._patch_with(
            owner, {"password": "owners-new-pass-1", "current_password": CURRENT}
        )

        self.assertEqual(statuses, [400, 400, 400, 429])
        self.assertEqual(change, 200)
        self.assertTrue(
            User.objects.get(pk=self.user.pk).check_password("owners-new-pass-1")
        )

    def test_wrong_guesses_of_every_sign_in_add_up_to_an_account_cap(self):
        self._limit(
            {"current_password": "100/hour", "current_password_account": "3/hour"}
        )
        wrong = {"password": "new-pass-123", "current_password": "guess"}

        statuses = [self._patch_with(self._sign_in_client(), wrong) for _ in range(4)]

        self.assertEqual(statuses, [400, 400, 400, 429])

    def test_sign_ins_do_not_use_up_the_current_password_budget(self):
        self._limit(
            {
                "auth": "3/minute",
                "current_password": "3/hour",
                "current_password_account": "3/hour",
            }
        )

        sign_ins = [self._sign_in_status() for _ in range(3)]
        change = self._patch({"password": "new-pass-123", "current_password": CURRENT})

        self.assertEqual(sign_ins, [200, 200, 200])
        self.assertEqual(change, 200)

    def test_wrong_current_passwords_do_not_lock_the_sign_in(self):
        self._limit({"auth": "3/minute", "current_password_account": "2/hour"})
        wrong = {"password": "new-pass-123", "current_password": "guess"}

        statuses = [self._patch(wrong) for _ in range(3)]

        self.assertEqual(statuses, [400, 400, 429])
        self.assertEqual(self._sign_in_status(), 200)

    def test_a_missing_and_a_wrong_current_password_have_their_own_codes(self):
        client = client_for(self.user)
        url = f"/api/user/{self.user.pk}/"

        missing = client.patch(url, {"password": "new-pass-123"}, format="json")
        wrong = client.patch(
            url,
            {"password": "new-pass-123", "current_password": "guess"},
            format="json",
        )

        self.assertEqual(
            missing.json()["errors"][0]["code"], "current_password_required"
        )
        self.assertEqual(
            wrong.json()["errors"][0]["code"], "current_password_incorrect"
        )

    def test_the_user_api_says_whether_the_account_has_a_password(self):
        url = f"/api/user/{self.user.pk}/"

        with_password = client_for(self.user).get(url).json()["has_password"]
        self.user.set_unusable_password()
        self.user.save(update_fields=["password"])
        without_password = client_for(self.user).get(url).json()["has_password"]

        self.assertIs(with_password, True)
        self.assertIs(without_password, False)

    def test_the_answer_to_setting_a_first_password_says_it_has_one(self):
        self.user.set_unusable_password()
        self.user.save(update_fields=["password"])
        refresh = session_token_for(self.user, signed_in_at=int(time.time()))
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")

        response = client.patch(
            f"/api/user/{self.user.pk}/", {"password": "first-local-1"}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertIs(response.json()["has_password"], True)

    def test_a_reset_landing_between_the_check_and_the_write_wins(self):
        uid, token = reset_link(self.user)
        real_set = user_serializers.set_password_if_allowed

        def reset_meanwhile(instance: User, validated_data: dict[str, object]) -> bool:
            APIClient().post(
                CONFIRM_URL,
                {"uid": uid, "token": token, "new_password": "Brand-new-pass-42"},
            )
            return real_set(instance, validated_data)

        with mock.patch.object(
            user_serializers, "set_password_if_allowed", reset_meanwhile
        ):
            status = self._patch(
                {"password": "attacker-pass-1", "current_password": CURRENT}
            )

        self.assertEqual(status, 409)
        self.assertTrue(
            User.objects.get(pk=self.user.pk).check_password("Brand-new-pass-42")
        )

    def _as_sso_only(self, signed_in_at: int) -> APIClient:
        self.user.set_unusable_password()
        self.user.save(update_fields=["password"])
        refresh = session_token_for(self.user, signed_in_at=signed_in_at)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {refresh.access_token}")
        return client

    def test_an_sso_only_account_changes_its_email_right_after_signing_in(self):
        client = self._as_sso_only(int(time.time()))

        response = client.patch(
            f"/api/user/{self.user.pk}/", {"email": "new@corp.example"}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(User.objects.get(pk=self.user.pk).email, "new@corp.example")

    def test_an_sso_only_account_must_sign_in_again_after_ten_minutes(self):
        client = self._as_sso_only(int(time.time()) - 11 * 60)

        response = client.patch(
            f"/api/user/{self.user.pk}/", {"password": "first-local-1"}, format="json"
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            response.json()["errors"][0]["code"], "reauthentication_required"
        )
        self.assertFalse(User.objects.get(pk=self.user.pk).has_usable_password())

    def test_a_renewed_remember_me_session_keeps_its_end(self):
        response = APIClient().post(
            OBTAIN_URL,
            {"username": self.user.username, "password": CURRENT, "remember_me": True},
            format="json",
        )
        old = RefreshToken(response.json()["refresh"])
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.json()['access']}")
        client.cookies["refresh"] = str(old)

        later = simplejwt_tokens.aware_utcnow() + datetime.timedelta(minutes=2)

        with mock.patch.object(simplejwt_tokens, "aware_utcnow", return_value=later):
            renewed = client.patch(
                f"/api/user/{self.user.pk}/",
                {"password": "new-pass-123", "current_password": CURRENT},
                format="json",
            )
            token = RefreshToken(renewed.cookies["refresh"].value, verify=False)

        self.assertEqual(token["exp"], old["exp"])
        self.assertEqual(token["remember_until"], old["exp"])


class LoadedUserRowIsNotSavedWholeTest(TestCase):
    def setUp(self):
        cache.clear()

    def test_a_reset_does_not_bring_back_a_deleted_account(self):
        user = create_test_user(email="leaver@example.com", is_staff=True)
        uid, token = reset_link(user)
        pk = user.pk
        real_validate = password_reset.validate_password

        def deleted_meanwhile(password: str, user: User | None = None) -> None:
            User.objects.get(pk=pk).delete()
            real_validate(password, user)

        with mock.patch.object(password_reset, "validate_password", deleted_meanwhile):
            response = APIClient().post(
                CONFIRM_URL,
                {"uid": uid, "token": token, "new_password": "Brand-new-pass-42"},
            )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(User.objects.filter(pk=pk).exists())

    def test_an_admin_edit_does_not_bring_back_a_deleted_account(self):
        admin = create_test_user(is_admin=True)
        user = create_test_user()
        pk = user.pk
        real_assign = user_serializers.assign_fields

        def deleted_meanwhile(
            instance: User, validated_data: dict[str, object], fields: tuple[str, ...]
        ) -> None:
            User.objects.get(pk=pk).delete()
            real_assign(instance, validated_data, fields)

        with mock.patch.object(user_serializers, "assign_fields", deleted_meanwhile):
            response = client_for(admin).patch(
                f"/api/manage/user/{pk}/", {"first_name": "Renamed"}, format="json"
            )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(User.objects.filter(pk=pk).exists())

    def test_a_self_edit_of_a_deleted_account_is_a_404(self):
        user = create_test_user()
        pk = user.pk

        def deleted_meanwhile(
            serializer: UserSerializer, instance: User, value: int
        ) -> None:
            User.objects.get(pk=pk).delete()

        with mock.patch.object(
            UserSerializer, "queue_semantic_search_jobs", deleted_meanwhile
        ):
            response = client_for(user).patch(
                f"/api/user/{pk}/", {"semantic_search_topk": 50}, format="json"
            )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(User.objects.filter(pk=pk).exists())

    def test_an_admin_edit_keeps_the_users_own_password_change(self):
        admin = create_test_user(is_admin=True)
        user = create_test_user(password="leakedpass123")
        real_assign = user_serializers.assign_fields

        def user_changes_password_meanwhile(
            instance: User, validated_data: dict[str, object], fields: tuple[str, ...]
        ) -> None:
            client_for(User.objects.get(pk=user.pk)).patch(
                f"/api/user/{user.pk}/",
                {"password": "fresh-secret-99", "current_password": "leakedpass123"},
                format="json",
            )
            real_assign(instance, validated_data, fields)

        with mock.patch.object(
            user_serializers, "assign_fields", user_changes_password_meanwhile
        ):
            response = client_for(admin).patch(
                f"/api/manage/user/{user.pk}/", {"first_name": "Renamed"}, format="json"
            )

        self.assertEqual(response.status_code, 200)
        row = User.objects.get(pk=user.pk)
        self.assertEqual(row.first_name, "Renamed")
        self.assertTrue(row.check_password("fresh-secret-99"))
        self.assertFalse(row.check_password("leakedpass123"))


class SsoLinkSavesNoLoadedRowTest(TestCase):
    def setUp(self):
        _make_social_app()
        self.adapter = SSOSocialAccountAdapter()
        self.request = _request()

    def test_a_link_does_not_bring_back_a_deleted_account(self):
        user = admin_sets_email(create_test_user(email=""), "sso@example.com")
        pk = user.pk
        real_lookup = adapters._account_with_email

        def deleted_meanwhile(email: str) -> object:
            match = real_lookup(email)
            User.objects.get(pk=pk).delete()
            return match

        with mock.patch.object(adapters, "_account_with_email", deleted_meanwhile):
            reason = _bounce_reason(
                self.adapter, self.request, _make_social_login(email="sso@example.com")
            )

        self.assertEqual(reason, "not_authenticated")
        self.assertFalse(User.objects.filter(pk=pk).exists())
        self.assertFalse(SocialAccount.objects.exists())

    def _link_after(self, change: dict[str, object]) -> str | None:
        user = admin_sets_email(create_test_user(email=""), "sso@example.com")
        self.user = user
        real_lookup = adapters._account_with_email

        def changed_meanwhile(email: str) -> object:
            match = real_lookup(email)
            User.objects.filter(pk=user.pk).update(**change)
            return match

        with mock.patch.object(adapters, "_account_with_email", changed_meanwhile):
            return _bounce_reason(
                self.adapter, self.request, _make_social_login(email="sso@example.com")
            )

    def test_a_link_keeps_a_deactivation_made_meanwhile(self):
        reason = self._link_after({"is_active": False})

        self.assertEqual(reason, "not_authenticated")
        self.assertFalse(User.objects.get(pk=self.user.pk).is_active)
        self.assertFalse(SocialAccount.objects.exists())

    def test_a_link_refuses_an_address_changed_meanwhile(self):
        reason = self._link_after(
            {"email": "other@example.com", "email_trusted": False}
        )

        self.assertEqual(reason, "not_authenticated")
        self.assertFalse(SocialAccount.objects.exists())

    def test_a_link_writes_back_no_column_it_loaded(self):
        user = admin_sets_email(create_test_user(email=""), "sso@example.com")
        real_connect = SocialLogin.connect

        def renamed_meanwhile(
            sociallogin: SocialLogin, request: object, linked: User
        ) -> None:
            User.objects.filter(pk=linked.pk).update(first_name="Changed")
            real_connect(sociallogin, request, linked)

        with mock.patch.object(SocialLogin, "connect", renamed_meanwhile):
            _bounce_reason(
                self.adapter, self.request, _make_social_login(email="sso@example.com")
            )

        self.assertEqual(User.objects.get(pk=user.pk).first_name, "Changed")


class SsoLinksOnlyTrustedEmailTest(TestCase):
    def setUp(self):
        cache.clear()
        _make_social_app()
        self.adapter = SSOSocialAccountAdapter()
        self.request = _request()

    def _first_login(self, email: str = "victim@corp.example") -> str | None:
        return _bounce_reason(
            self.adapter,
            self.request,
            _make_social_login(email=email, uid="victim-sub"),
        )

    def test_an_email_typed_into_ones_own_profile_never_links(self):
        squatter = create_test_user(email="", password=CURRENT)
        client_for(squatter).patch(
            f"/api/user/{squatter.pk}/",
            {"email": "victim@corp.example", "current_password": CURRENT},
            format="json",
        )

        self.assertEqual(self._first_login(), "email_not_trusted")
        self.assertFalse(SocialAccount.objects.exists())

    def test_a_self_edit_clears_the_trust_an_admin_gave(self):
        user = create_test_user(
            email="old@corp.example", email_trusted=True, password=CURRENT
        )

        client_for(user).patch(
            f"/api/user/{user.pk}/",
            {"email": "victim@corp.example", "current_password": CURRENT},
            format="json",
        )

        self.assertFalse(User.objects.get(pk=user.pk).email_trusted)

    def test_an_address_that_only_folds_to_the_old_one_is_not_trusted(self):
        user = create_test_user(
            email="stra\u00dfe@corp.example", email_trusted=True, password=CURRENT
        )

        client_for(user).patch(
            f"/api/user/{user.pk}/",
            {"email": "strasse@corp.example", "current_password": CURRENT},
            format="json",
        )

        self.assertFalse(User.objects.get(pk=user.pk).email_trusted)

    def test_a_case_change_by_the_user_is_not_trusted(self):
        user = create_test_user(
            email="victim@corp.example", email_trusted=True, password=CURRENT
        )

        client_for(user).patch(
            f"/api/user/{user.pk}/",
            {"email": "Victim@corp.example", "current_password": CURRENT},
            format="json",
        )

        self.assertFalse(User.objects.get(pk=user.pk).email_trusted)

    def test_only_ascii_case_is_ignored_when_matching_addresses(self):
        self.assertTrue(adapters.same_address("Alice@Example.com", "alice@example.com"))
        self.assertFalse(
            adapters.same_address("alice@github.com", "alice@g\u0131thub.com")
        )
        self.assertFalse(
            adapters.same_address("strasse@corp.example", "stra\u00dfe@corp.example")
        )

    def test_a_kelvin_sign_never_matches_a_k(self):
        admin_sets_email(create_test_user(email=""), "kate@corp.example")

        reason = _bounce_reason(
            self.adapter,
            self.request,
            _make_social_login(email="\u212aate@corp.example", uid="kelvin-sub"),
        )

        self.assertNotEqual(reason, None)
        self.assertFalse(SocialAccount.objects.exists())

    def test_an_identical_non_ascii_address_links(self):
        user = create_test_user(email="\u00c9LODIE@corp.example", email_trusted=True)

        reason = _bounce_reason(
            self.adapter,
            self.request,
            _make_social_login(email="\u00c9LODIE@corp.example", uid="elodie-sub"),
        )

        self.assertIsNone(reason)
        self.assertEqual(SocialAccount.objects.get(uid="elodie-sub").user_id, user.pk)

    def test_a_staff_user_who_is_not_superuser_creates_trusted_accounts(self):
        create_test_user(is_admin=True)
        staff = create_test_user(is_staff=True)
        response = client_for(staff).post(
            "/api/user/",
            {
                "username": "staffmade",
                "password": "correct horse battery",
                "email": "staffmade@corp.example",
                "first_name": "Staff",
                "last_name": "Made",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        made = User.objects.get(username="staffmade")
        self.assertFalse(made.is_superuser)
        self.assertTrue(made.email_trusted)

    def test_sending_the_same_email_back_keeps_its_trust(self):
        user = create_test_user(email="victim@corp.example", email_trusted=True)

        client_for(user).patch(
            f"/api/user/{user.pk}/",
            {"email": "victim@corp.example", "first_name": "Same"},
            format="json",
        )

        self.assertTrue(User.objects.get(pk=user.pk).email_trusted)

    def test_an_email_an_admin_set_links(self):
        admin = create_test_user(is_admin=True)
        user = create_test_user(email="")
        client_for(admin).patch(
            f"/api/manage/user/{user.pk}/",
            {"email": "victim@corp.example"},
            format="json",
        )

        self.assertIsNone(self._first_login())
        self.assertEqual(SocialAccount.objects.get(uid="victim-sub").user_id, user.pk)

    def test_an_account_an_admin_created_links(self):
        admin = create_test_user(is_admin=True)
        client_for(admin).post(
            "/api/user/",
            {
                "username": "victim",
                "password": "correct horse battery",
                "email": "victim@corp.example",
            },
            format="json",
        )

        self.assertTrue(User.objects.get(username="victim").email_trusted)

    def test_the_first_admins_email_is_trusted(self):
        APIClient().post(
            "/api/user/",
            {
                "username": "admin",
                "password": "correct horse battery",
                "email": "admin@corp.example",
                "first_name": "Ad",
                "last_name": "Min",
            },
            format="json",
        )

        self.assertTrue(User.objects.get(username="admin").email_trusted)

    def test_an_idp_verified_email_of_a_linked_account_becomes_trusted(self):
        user = create_test_user(email="victim@corp.example")
        account = SocialAccount.objects.create(
            user=user, provider="keycloak", uid="victim-sub"
        )
        sociallogin = _make_social_login(email="victim@corp.example", uid="victim-sub")
        sociallogin.user = user
        sociallogin.account = account

        self.assertIsNone(_bounce_reason(self.adapter, self.request, sociallogin))
        self.assertTrue(User.objects.get(pk=user.pk).email_trusted)


class SsoProvisionsOneAccountPerEmailTest(TestCase):
    @override_config(OIDC_ALLOW_SIGNUP=True)
    def test_two_first_logins_at_once_make_one_account(self):
        _make_social_app()
        _configure_email()
        adapter = SSOSocialAccountAdapter()
        logins = []
        for uid, username in (("sub-a", "victim"), ("sub-b", "victim2")):
            sociallogin = _make_social_login(email="victim@corp.example", uid=uid)
            sociallogin.user = User(username=username, email="victim@corp.example")
            logins.append(sociallogin)
        for sociallogin in logins:
            self.assertIsNone(_bounce_reason(adapter, _request(), sociallogin))

        steps: list[tuple[str, int]] = []
        real_hold = adapters.hold_signups
        real_lookup = adapters._account_with_email
        real_save = SocialLogin.save

        def hold() -> None:
            steps.append(("hold", len(connection.savepoint_ids)))
            real_hold()

        def lookup(email: str) -> object:
            steps.append(("lookup", len(connection.savepoint_ids)))
            return real_lookup(email)

        def insert(
            sociallogin: SocialLogin, request: object, connect: bool = False
        ) -> None:
            steps.append(("insert", len(connection.savepoint_ids)))
            real_save(sociallogin, request, connect=connect)

        outer = len(connection.savepoint_ids)
        with (
            mock.patch.object(adapters, "hold_signups", hold),
            mock.patch.object(adapters, "_account_with_email", lookup),
            mock.patch.object(SocialLogin, "save", insert),
        ):
            adapter.save_user(_request(), logins[0])
            with self.assertRaises(ImmediateHttpResponse):
                adapter.save_user(_request(), logins[1])

        first = steps[:3]
        self.assertEqual([name for name, _ in first], ["hold", "lookup", "insert"])
        self.assertTrue(all(depth > outer for _, depth in first))
        self.assertEqual(len({depth for _, depth in first}), 1)
        self.assertEqual([name for name, _ in steps[3:]], ["hold", "lookup"])

        self.assertEqual(
            User.objects.filter(email__iexact="victim@corp.example").count(), 1
        )
        self.assertTrue(User.objects.get(username="victim").email_trusted)


class ExistingEmailTrustTest(TestCase):
    def _migrate(self) -> dict[int, bool]:
        migration = importlib.import_module("api.migrations.0258_user_email_trusted")
        migration.trust_existing_emails(django_apps, None)
        return dict(User.objects.values_list("pk", "email_trusted"))

    def _users_without_admin_or_idp(self) -> tuple[User, User]:
        typed = create_test_user(email="typed@corp.example")
        no_email = create_test_user(email="")
        User.objects.update(email_trusted=False)
        return typed, no_email

    def test_with_registration_off_every_existing_email_is_trusted(self):
        with override_config(ALLOW_REGISTRATION=False):
            typed, no_email = self._users_without_admin_or_idp()
            trusted = self._migrate()

        self.assertEqual([trusted[typed.pk], trusted[no_email.pk]], [True, False])

    def test_without_a_stored_registration_setting_its_default_off_applies(self):
        Constance = django_apps.get_model("constance", "Constance")
        Constance.objects.filter(key="ALLOW_REGISTRATION").delete()
        typed, _ = self._users_without_admin_or_idp()

        self.assertIs(self._migrate()[typed.pk], True)

    @override_config(ALLOW_REGISTRATION=True)
    def test_existing_emails_are_trusted_only_for_admins_and_idp_verified_ones(self):
        admin = create_test_user(is_admin=True, email="admin@corp.example")
        never_signed_in = create_test_user(email="waiting@corp.example")
        signed_in = create_test_user(email="typed@corp.example")
        RefreshToken.for_user(signed_in)
        linked = create_test_user(email="linked@corp.example")
        RefreshToken.for_user(linked)
        SocialAccount.objects.create(
            user=linked,
            provider="keycloak",
            uid="linked-sub",
            extra_data={"email": "Linked@corp.example", "email_verified": True},
        )
        provisioned = create_test_user(email="provisioned@corp.example")
        RefreshToken.for_user(provisioned)
        EmailAddress.objects.create(
            user=provisioned,
            email="provisioned@corp.example",
            verified=True,
            primary=True,
        )
        User.objects.update(email_trusted=False)

        trusted = self._migrate()
        self.assertEqual(
            [
                trusted[u.pk]
                for u in (admin, never_signed_in, signed_in, linked, provisioned)
            ],
            [True, False, False, True, True],
        )


class DjangoAdminUserChangeTest(TestCase):
    def setUp(self):
        self.model_admin = admin.site._registry[User]
        self.superuser = create_test_user(is_admin=True)
        self.request = RequestFactory().post("/api/django-admin/")
        self.request.user = self.superuser

    def _save(self, obj: User, changed: list[str]) -> None:
        self.model_admin.save_model(
            self.request, obj, mock.Mock(changed_data=changed), True
        )

    def test_a_stale_change_form_keeps_a_password_set_meanwhile(self):
        user = create_test_user(password="leakedpass123")
        stale = User.objects.get(pk=user.pk)
        fresh = User.objects.get(pk=user.pk)
        fresh.set_password("fresh-secret-99")
        fresh.save(update_fields=["password"])
        stale.first_name = "Renamed"

        self._save(stale, ["first_name"])

        row = User.objects.get(pk=user.pk)
        self.assertEqual(row.first_name, "Renamed")
        self.assertTrue(row.check_password("fresh-secret-99"))

    def test_the_password_hash_and_the_trust_are_read_only(self):
        user = create_test_user()
        readonly = set(self.model_admin.get_readonly_fields(self.request, user))

        self.assertTrue({"password", "email_trusted"} <= readonly)

    def test_staff_cannot_change_a_superuser_there(self):
        staff = create_test_user(is_staff=True)
        self.request.user = staff
        with mock.patch.object(User, "has_perm", return_value=True):
            self.assertFalse(
                self.model_admin.has_change_permission(self.request, self.superuser)
            )
            self.assertTrue(
                self.model_admin.has_change_permission(self.request, create_test_user())
            )

    def test_staff_can_neither_view_nor_delete_a_superuser_there(self):
        self.request.user = create_test_user(is_staff=True)
        with mock.patch.object(User, "has_perm", return_value=True):
            self.assertFalse(
                self.model_admin.has_view_permission(self.request, self.superuser)
            )
            self.assertFalse(
                self.model_admin.has_delete_permission(self.request, self.superuser)
            )
            self.assertTrue(
                self.model_admin.has_delete_permission(self.request, create_test_user())
            )

    def test_only_a_superuser_changes_groups_there(self):
        group_admin = admin.site._registry[Group]
        self.request.user = create_test_user(is_staff=True)
        with mock.patch.object(User, "has_perm", return_value=True):
            self.assertFalse(group_admin.has_change_permission(self.request))
            self.assertFalse(group_admin.has_add_permission(self.request))
        self.request.user = self.superuser
        self.assertTrue(group_admin.has_change_permission(self.request))

    def test_only_a_superuser_edits_privileges_there(self):
        user = create_test_user()
        self.request.user = create_test_user(is_staff=True)

        readonly = set(self.model_admin.get_readonly_fields(self.request, user))

        self.assertTrue(
            {"is_superuser", "is_staff", "groups", "user_permissions"} <= readonly
        )

    def test_an_email_set_there_is_trusted(self):
        user = create_test_user(email="")
        user.email = "set-by-admin@corp.example"

        self._save(user, ["email"])

        self.assertTrue(User.objects.get(pk=user.pk).email_trusted)
