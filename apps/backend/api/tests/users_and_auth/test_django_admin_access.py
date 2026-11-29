from unittest import mock

from allauth.socialaccount.models import SocialAccount
from django.contrib import admin
from django.contrib.auth.models import Permission
from django.core.cache import cache
from django.test import Client, RequestFactory, TestCase
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken

from api.models import User
from api.tests.utils import create_test_user

ADMIN_LOGIN_URL = "/api/django-admin/login/"
PASSWORD_CHANGE_URL = "/api/django-admin/password_change/"
OBTAIN_URL = "/api/auth/token/obtain/"
PASSWORD = "staff-password-1"
THIRD_PARTY_MODELS = (
    "socialaccount.SocialApp",
    "socialaccount.SocialAccount",
    "socialaccount.SocialToken",
    "account.EmailAddress",
    "token_blacklist.OutstandingToken",
    "token_blacklist.BlacklistedToken",
    "constance.Config",
)


class DjangoAdminLoginThrottleTest(TestCase):
    def setUp(self):
        cache.clear()
        rates = mock.patch.dict(SimpleRateThrottle.THROTTLE_RATES, {"auth": "3/minute"})
        rates.start()
        self.addCleanup(rates.stop)
        self.staff = create_test_user(is_admin=True, password=PASSWORD)
        self.client = Client()

    def _log_in(self, password: str) -> int:
        return self.client.post(
            ADMIN_LOGIN_URL,
            {"username": self.staff.username, "password": password},
        ).status_code

    def test_the_right_password_signs_in(self):
        self.assertEqual(self._log_in(PASSWORD), 302)

    def test_failed_sign_ins_lock_the_admin_login_even_for_the_right_password(self):
        failures = [self._log_in("guess") for _ in range(3)]

        locked = self.client.post(
            ADMIN_LOGIN_URL, {"username": self.staff.username, "password": PASSWORD}
        )

        self.assertEqual(failures, [200, 200, 200])
        self.assertEqual(locked.status_code, 200)
        self.assertContains(locked, "Too many failed sign-ins")
        self.assertNotIn("_auth_user_id", self.client.session)

    def test_admin_failures_share_the_sign_in_budget(self):
        for _ in range(3):
            self._log_in("guess")

        sign_in = APIClient().post(
            OBTAIN_URL,
            {"username": self.staff.username, "password": PASSWORD},
            format="json",
        )

        self.assertEqual(sign_in.status_code, 429)


class DjangoAdminPasswordChangeThrottleTest(TestCase):
    def setUp(self):
        cache.clear()
        rates = mock.patch.dict(
            SimpleRateThrottle.THROTTLE_RATES, {"current_password": "3/hour"}
        )
        rates.start()
        self.addCleanup(rates.stop)
        self.staff = create_test_user(is_admin=True, password=PASSWORD)
        self.client = Client()
        self.client.force_login(self.staff)

    def _change(self, old_password: str) -> int:
        return self.client.post(
            PASSWORD_CHANGE_URL,
            {
                "old_password": old_password,
                "new_password1": "Fresh-admin-pass-42",
                "new_password2": "Fresh-admin-pass-42",
            },
        ).status_code

    def test_the_right_password_changes_it_and_ends_the_other_sessions(self):
        session = RefreshToken.for_user(self.staff)

        self.assertEqual(self._change(PASSWORD), 302)

        self.assertTrue(
            User.objects.get(pk=self.staff.pk).check_password("Fresh-admin-pass-42")
        )
        self.assertTrue(
            BlacklistedToken.objects.filter(token__jti=session["jti"]).exists()
        )

    def test_wrong_old_passwords_lock_it_even_for_the_right_one(self):
        failures = [self._change("guess") for _ in range(3)]

        locked = self.client.post(
            PASSWORD_CHANGE_URL,
            {
                "old_password": PASSWORD,
                "new_password1": "Fresh-admin-pass-42",
                "new_password2": "Fresh-admin-pass-42",
            },
        )

        self.assertEqual(failures, [200, 200, 200])
        self.assertContains(locked, "Too many wrong current passwords")
        self.assertTrue(User.objects.get(pk=self.staff.pk).check_password(PASSWORD))


class ThirdPartyAdminsAreSuperuserOnlyTest(TestCase):
    def setUp(self):
        self.request = RequestFactory().get("/api/django-admin/")

    def _model_admins(self) -> list[admin.ModelAdmin]:
        registered = {
            model._meta.label: model_admin
            for model, model_admin in admin.site._registry.items()
        }
        return [registered[label] for label in THIRD_PARTY_MODELS]

    def test_staff_with_every_permission_get_nothing(self):
        self.request.user = create_test_user(is_staff=True)
        with (
            mock.patch.object(User, "has_perm", return_value=True),
            mock.patch.object(User, "has_module_perms", return_value=True),
        ):
            for model_admin in self._model_admins():
                with self.subTest(model_admin=type(model_admin).__name__):
                    self.assertFalse(model_admin.has_module_permission(self.request))
                    self.assertFalse(model_admin.has_view_permission(self.request))
                    self.assertFalse(model_admin.has_add_permission(self.request))
                    self.assertFalse(model_admin.has_change_permission(self.request))
                    self.assertFalse(model_admin.has_delete_permission(self.request))

    def test_superusers_still_see_them(self):
        self.request.user = create_test_user(is_admin=True)
        for model_admin in self._model_admins():
            with self.subTest(model_admin=type(model_admin).__name__):
                self.assertTrue(model_admin.has_view_permission(self.request))

    def test_staff_granted_change_socialaccount_cannot_relink_an_identity(self):
        superuser = create_test_user(is_admin=True)
        staff = create_test_user(is_staff=True)
        staff.user_permissions.add(
            Permission.objects.get(codename="change_socialaccount")
        )
        account = SocialAccount.objects.create(
            user=superuser, provider="openid_connect", uid="subject-1"
        )
        client = Client()
        client.force_login(staff)

        response = client.post(
            f"/api/django-admin/socialaccount/socialaccount/{account.pk}/change/",
            {"user": staff.pk, "provider": "openid_connect", "uid": "subject-1"},
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(SocialAccount.objects.get(pk=account.pk).user_id, superuser.pk)
