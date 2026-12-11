import time
from datetime import timedelta
from unittest.mock import PropertyMock, patch
from urllib.parse import parse_qs, urlsplit

from allauth.socialaccount.models import SocialApp
from constance.test import override_config
from django.contrib.sites.models import Site
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from api.accounts.mobile_sso import (
    FLOW_KEY,
    FLOW_SECONDS,
    HandoffCode,
    allowed_redirect,
    challenge_of,
)
from api.accounts.tokens import RENEWABLE_CLAIM
from api.tests.utils import create_test_user
from api.views.sso import LibrePhotosOIDCAdapter

VERIFIER = "v" * 43
OTHER_VERIFIER = "w" * 43
APP = "librephotos://sso"
EXPO_GO = "exp://192.168.1.5:8081/--/sso"
START = "/api/auth/sso/mobile/start/keycloak/"
TOKEN = "/api/auth/sso/mobile/token/"
FINISH = "/api/auth/sso/finish/"
IDP = {
    "authorization_endpoint": "https://idp.example.com/auth",
    "token_endpoint": "https://idp.example.com/token",
    "userinfo_endpoint": "https://idp.example.com/userinfo",
}


def _social_app():
    app = SocialApp.objects.create(
        provider="openid_connect",
        provider_id="keycloak",
        name="Keycloak",
        client_id="librephotos",
        secret="s3cret",
        settings={"server_url": "https://idp.example.com"},
    )
    app.sites.add(Site.objects.get_current())


@override_settings(MOBILE_SSO_REDIRECTS=["librephotos://", "exp://192.168.1.5:8081"])
class AllowedRedirectTest(TestCase):
    def test_the_app_scheme_and_a_listed_expo_go_address_pass(self):
        self.assertTrue(allowed_redirect(APP))
        self.assertTrue(allowed_redirect("librephotos://anything/else?x=1"))
        self.assertTrue(allowed_redirect(EXPO_GO))

    def test_anything_else_is_refused(self):
        for uri in (
            "https://evil.example.com/steal",
            "http://localhost/",
            "exp://evil.example.com:8081/--/sso",
            "exp://192.168.1.5:8082/--/sso",
            "javascript:alert(1)",
            "/relative",
            "",
            "librephotos-evil://sso",
        ):
            with self.subTest(uri=uri):
                self.assertFalse(allowed_redirect(uri))

    @override_settings(MOBILE_SSO_REDIRECTS=["https://photos.example.com"])
    def test_a_web_address_is_never_a_target_even_when_listed(self):
        self.assertFalse(allowed_redirect("https://photos.example.com/x"))

    def test_a_desktop_loopback_address_passes_on_any_port(self):
        for uri in (
            "http://127.0.0.1:49152/sso",
            "http://127.0.0.1:8/sso?state=abc",
        ):
            with self.subTest(uri=uri):
                self.assertTrue(allowed_redirect(uri))

    def test_only_a_loopback_ip_with_a_port_is_a_desktop_address(self):
        for uri in (
            "http://localhost:49152/sso",
            "http://127.0.0.1/sso",
            "http://127.0.0.1:0/sso",
            "https://127.0.0.1:49152/sso",
            "http://127.0.0.2:49152/sso",
            "http://user@127.0.0.1:49152/sso",
            "http://127.0.0.1:49152@evil.example.com/sso",
            "http://127.0.0.1.evil.example.com:49152/sso",
            "http://127.0.0.1:notaport/sso",
            "http://[::1/sso",
            "http://[::1]:61000/sso",
            "http://127.0.0.1:49152/",
            "http://127.0.0.1:49152/sso/",
            "http://127.0.0.1:49152/other",
            "http://127.0.0.1:49152/sso#x",
        ):
            with self.subTest(uri=uri):
                self.assertFalse(allowed_redirect(uri))

    @override_settings(DESKTOP_SSO_LOOPBACK=False)
    def test_the_loopback_address_can_be_turned_off(self):
        self.assertFalse(allowed_redirect("http://127.0.0.1:49152/sso"))

    @override_settings(MOBILE_SSO_REDIRECTS=[])
    def test_the_loopback_address_does_not_need_the_app_list(self):
        self.assertTrue(allowed_redirect("http://127.0.0.1:49152/sso"))


@override_config(OIDC_ENABLED=True)
@override_settings(
    FRONTEND_BASE_URL="https://photos.example.com",
    MOBILE_SSO_REDIRECTS=["librephotos://"],
)
class MobileStartTest(TestCase):
    def setUp(self):
        _social_app()

    def start(self, redirect_uri=APP, verifier=VERIFIER):
        with patch.object(
            LibrePhotosOIDCAdapter,
            "openid_config",
            new_callable=PropertyMock,
            return_value=IDP,
        ):
            return self.client.get(
                START,
                {
                    "redirect_uri": redirect_uri,
                    "code_challenge": challenge_of(verifier),
                },
            )

    def test_an_allowed_app_address_goes_to_the_provider_and_is_remembered(self):
        resp = self.start()

        self.assertEqual(resp.status_code, 302)
        self.assertTrue(resp["Location"].startswith("https://idp.example.com/auth"))
        self.assertEqual(self.client.session[FLOW_KEY]["redirect_uri"], APP)

    def test_a_desktop_loopback_address_is_remembered(self):
        loopback = "http://127.0.0.1:49152/sso?state=s1"
        resp = self.start(redirect_uri=loopback)

        self.assertEqual(resp.status_code, 302)
        self.assertEqual(self.client.session[FLOW_KEY]["redirect_uri"], loopback)

    def test_an_address_not_on_the_list_is_refused_without_a_redirect(self):
        resp = self.start(redirect_uri="https://evil.example.com/steal")

        self.assertEqual(resp.status_code, 400)
        self.assertNotIn("Location", resp)
        self.assertNotIn(FLOW_KEY, self.client.session)

    def test_a_malformed_challenge_is_refused(self):
        resp = self.client.get(START, {"redirect_uri": APP, "code_challenge": "short"})

        self.assertEqual(resp.status_code, 400)

    @override_config(OIDC_ENABLED=False)
    def test_it_is_gone_while_sso_is_off(self):
        self.assertEqual(self.start().status_code, 404)

    @override_settings(FRONTEND_BASE_URL="")
    def test_a_missing_public_url_is_told_to_the_app(self):
        resp = self.client.get(
            START,
            {"redirect_uri": APP, "code_challenge": challenge_of(VERIFIER)},
            HTTP_HOST="backend",
        )

        self.assertEqual(
            resp["Location"], "librephotos://sso?sso_error=public_url_not_configured"
        )

    def test_a_web_sign_in_afterwards_forgets_the_app(self):
        self.start()
        with patch.object(
            LibrePhotosOIDCAdapter,
            "openid_config",
            new_callable=PropertyMock,
            return_value=IDP,
        ):
            self.client.get("/api/accounts/oidc/keycloak/login/")

        self.assertNotIn(FLOW_KEY, self.client.session)

    def test_a_provider_error_goes_back_to_the_app(self):
        resp = self.start()
        state = parse_qs(urlsplit(resp["Location"]).query)["state"][0]

        with self.assertLogs("api.accounts.adapters", "WARNING"):
            resp = self.client.get(
                "/api/accounts/oidc/keycloak/login/callback/",
                {"error": "access_denied", "state": state},
            )

        self.assertEqual(
            resp["Location"], "librephotos://sso?sso_error=provider_cancelled"
        )
        self.assertNotIn(FLOW_KEY, self.client.session)


@override_settings(MOBILE_SSO_REDIRECTS=["librephotos://"])
class MobileHandoffTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.api = APIClient()

    def remember(self, redirect_uri=APP, started=None):
        session = self.client.session
        session[FLOW_KEY] = {
            "redirect_uri": redirect_uri,
            "challenge": challenge_of(VERIFIER),
            "started": int(time.time()) if started is None else started,
        }
        session.save()

    def finish(self):
        self.client.force_login(self.user)
        self.remember()
        return self.client.get(FINISH)

    def code_from(self, resp):
        location = urlsplit(resp["Location"])
        self.assertEqual(f"{location.scheme}://{location.netloc}{location.path}", APP)
        return parse_qs(location.query)["code"][0]

    def exchange(self, code, verifier=VERIFIER, **extra):
        return self.api.post(
            TOKEN, {"code": code, "code_verifier": verifier, **extra}, format="json"
        )

    def test_a_session_is_renewable_only_when_the_app_asks(self):
        plain = self.exchange(self.code_from(self.finish()))
        self.client.logout()
        renewable = self.exchange(self.code_from(self.finish()), renewable=True)

        self.assertNotIn(RENEWABLE_CLAIM, RefreshToken(plain.data["refresh"]).payload)
        self.assertIs(RefreshToken(renewable.data["refresh"])[RENEWABLE_CLAIM], True)

    def test_the_finish_hands_a_code_to_the_app_and_sets_no_cookies(self):
        resp = self.finish()

        self.code_from(resp)
        self.assertNotIn("access", resp.cookies)
        self.assertNotIn("_auth_user_id", self.client.session)
        self.assertNotIn(FLOW_KEY, self.client.session)

    def test_the_code_and_its_verifier_give_a_session_of_the_user(self):
        resp = self.exchange(self.code_from(self.finish()))

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(int(AccessToken(resp.data["access"])["user_id"]), self.user.pk)

    def test_a_code_works_once(self):
        code = self.code_from(self.finish())

        self.assertEqual(self.exchange(code).status_code, 200)
        self.assertEqual(self.exchange(code).status_code, 400)

    def test_a_wrong_verifier_gets_nothing_and_burns_the_code(self):
        code = self.code_from(self.finish())

        self.assertEqual(self.exchange(code, OTHER_VERIFIER).status_code, 400)
        self.assertEqual(self.exchange(code).status_code, 400)

    def test_an_expired_code_gets_nothing(self):
        with patch.object(HandoffCode, "lifetime", timedelta(seconds=-1)):
            code = self.code_from(self.finish())

        self.assertEqual(self.exchange(code).status_code, 400)

    def test_a_session_token_is_not_a_code(self):
        tokens = self.exchange(self.code_from(self.finish())).data

        self.assertEqual(self.exchange(tokens["refresh"]).status_code, 400)
        self.assertEqual(self.exchange(tokens["access"]).status_code, 400)

    def test_a_code_is_not_an_access_token(self):
        code = self.code_from(self.finish())

        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {code}")
        self.assertEqual(self.api.get("/api/user/").status_code, 401)

    def test_a_deactivated_account_gets_nothing(self):
        code = self.code_from(self.finish())
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])

        self.assertEqual(self.exchange(code).status_code, 400)

    def test_a_password_change_ends_a_pending_code(self):
        code = self.code_from(self.finish())
        self.user.set_password("a-new-password")
        self.user.save(update_fields=["password"])

        self.assertEqual(self.exchange(code).status_code, 400)

    def test_a_stale_start_falls_back_to_the_web(self):
        self.client.force_login(self.user)
        self.remember(started=int(time.time()) - FLOW_SECONDS - 1)

        resp = self.client.get(FINISH)

        self.assertEqual(resp["Location"], "/")

    def test_a_start_whose_address_was_taken_off_the_list_falls_back_to_the_web(self):
        self.client.force_login(self.user)
        self.remember(redirect_uri="exp://192.168.1.5:8081/--/sso")

        resp = self.client.get(FINISH)

        self.assertEqual(resp["Location"], "/")

    def test_an_unfinished_sign_in_tells_the_app(self):
        self.remember()

        resp = self.client.get(FINISH)

        self.assertEqual(
            resp["Location"], "librephotos://sso?sso_error=not_authenticated"
        )


class DesktopLoopbackHandoffTest(TestCase):
    def test_the_code_goes_to_the_loopback_address_with_its_state(self):
        user = create_test_user()
        loopback = "http://127.0.0.1:49152/sso?state=s1"
        self.client.force_login(user)
        session = self.client.session
        session[FLOW_KEY] = {
            "redirect_uri": loopback,
            "challenge": challenge_of(VERIFIER),
            "started": int(time.time()),
        }
        session.save()

        resp = self.client.get(FINISH)

        location = urlsplit(resp["Location"])
        self.assertEqual(
            (location.scheme, location.netloc, location.path),
            ("http", "127.0.0.1:49152", "/sso"),
        )
        query = parse_qs(location.query)
        self.assertEqual(query["state"], ["s1"])
        tokens = APIClient().post(
            TOKEN,
            {"code": query["code"][0], "code_verifier": VERIFIER},
            format="json",
        )
        self.assertEqual(tokens.status_code, 200)
