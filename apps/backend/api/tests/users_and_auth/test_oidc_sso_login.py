"""Tests for OIDC/SSO login (#401).

Three things are worth guarding here, in rising order of consequence:

* the public-URL plumbing, because behind the standard proxy the request cannot
  tell us the origin and a wrong ``redirect_uri`` breaks the flow outright;
* the JWT bridge, because it is what turns an external identity into a
  LibrePhotos credential;
* the adapter policy, because getting it wrong means account takeover — linking
  an unverified provider email onto an existing account, or provisioning a
  privileged user.
"""

import logging
from unittest.mock import PropertyMock, patch
from urllib.parse import parse_qs, urlsplit

import requests
from allauth.account.models import EmailAddress
from allauth.core.exceptions import ImmediateHttpResponse
from allauth.socialaccount.models import SocialAccount, SocialApp, SocialLogin
from allauth.socialaccount.providers.oauth2.client import OAuth2Error
from constance.test import override_config
from django.contrib.auth import get_user_model
from django.contrib.messages.middleware import MessageMiddleware
from django.contrib.sessions.middleware import SessionMiddleware
from django.contrib.sites.models import Site
from django.test import RequestFactory, TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from api.accounts.adapters import SSOSocialAccountAdapter
from api.accounts.public_url import is_internal_base_url, public_base_url
from api.models.email_config import EmailConfig
from api.tests.utils import create_test_user
from api.views.sso import LibrePhotosOIDCAdapter

User = get_user_model()

CONFIG_URL = "/api/auth/sso/config/"
FINISH_URL = "/api/auth/sso/finish/"
CALLBACK_PATH = "/api/accounts/oidc/keycloak/login/callback/"


def _request(path=CALLBACK_PATH):
    """A request complete enough for allauth to log a user in against.

    ``sociallogin.connect()`` touches the session and the message store, which a
    bare RequestFactory request does not have.
    """
    request = RequestFactory().get(path)
    SessionMiddleware(lambda r: None).process_request(request)
    request.session.save()
    MessageMiddleware(lambda r: None).process_request(request)
    return request


def _make_social_app(provider_id="keycloak", name="Keycloak"):
    """The admin-configured provider. allauth resolves it whenever it needs to
    turn a SocialAccount back into a provider, so linking needs one to exist."""
    app = SocialApp.objects.create(
        provider="openid_connect",
        provider_id=provider_id,
        name=name,
        client_id="librephotos",
        secret="s3cret",
        settings={"server_url": "https://idp.example.com"},
    )
    app.sites.add(Site.objects.get_current())
    return app


def _make_social_login(email="sso@example.com", verified=True, uid="idp-sub-1"):
    """A social login as it looks after the IdP round-trip but before commit."""
    account = SocialAccount(provider="keycloak", uid=uid)
    sociallogin = SocialLogin(user=User(), account=account)
    sociallogin.email_addresses = (
        [EmailAddress(email=email, verified=verified, primary=True)] if email else []
    )
    if email:
        sociallogin.account.extra_data = {"email": email, "email_verified": verified}
    else:
        sociallogin.account.extra_data = {}
    return sociallogin


def _configure_email():
    """Save a working email configuration, which sign-up over SSO requires.

    ``email_is_configured()`` reads the stored ``EmailConfig``, not Django's
    ``EMAIL_*`` settings, so overriding those would leave sign-up closed.
    """
    config = EmailConfig.load()
    config.provider = "custom"
    config.host = "smtp.example.com"
    config.from_email = "LibrePhotos <no-reply@example.com>"
    config.save()


def _bounce_reason(adapter, request, sociallogin):
    """Return the error reason the adapter bounced with, or None if allowed."""
    try:
        adapter.pre_social_login(request, sociallogin)
    except ImmediateHttpResponse as exc:
        return exc.response["Location"].split("sso_error=")[-1]
    return None


class PublicBaseUrlTest(TestCase):
    """The proxy rewrites Host for /api/, so the origin has to be configured."""

    def setUp(self):
        self.rf = RequestFactory()

    @override_settings(FRONTEND_BASE_URL="https://photos.example.com/")
    def test_prefers_configured_url_and_strips_trailing_slash(self):
        request = self.rf.get("/api/anything/", HTTP_HOST="backend")
        self.assertEqual(public_base_url(request), "https://photos.example.com")

    @override_settings(FRONTEND_BASE_URL="")
    def test_falls_back_to_request_origin_when_unconfigured(self):
        request = self.rf.get("/api/anything/", HTTP_HOST="localhost")
        self.assertEqual(public_base_url(request), "http://localhost")

    @override_settings(FRONTEND_BASE_URL="")
    def test_no_request_and_no_config_yields_empty(self):
        self.assertEqual(public_base_url(None), "")

    def test_internal_detection(self):
        self.assertTrue(is_internal_base_url(""))
        self.assertTrue(is_internal_base_url("http://backend"))
        self.assertTrue(is_internal_base_url("http://backend:8001/api"))
        # localhost is a legitimate public origin for a single-machine install.
        self.assertFalse(is_internal_base_url("http://localhost:3000"))
        self.assertFalse(is_internal_base_url("https://photos.example.com"))


class CallbackUrlTest(TestCase):
    """The redirect_uri must be browser-reachable and independent of the Host."""

    @override_settings(FRONTEND_BASE_URL="https://photos.example.com")
    def test_callback_url_uses_configured_origin_not_request_host(self):
        request = RequestFactory().get(CALLBACK_PATH, HTTP_HOST="backend")
        adapter = LibrePhotosOIDCAdapter(request, "keycloak")

        url = adapter.get_callback_url(request, app=None)

        self.assertEqual(url, f"https://photos.example.com{CALLBACK_PATH}")
        self.assertNotIn("backend", url)

    def test_the_provider_actually_uses_our_adapter(self):
        from allauth.socialaccount.providers.openid_connect.provider import (
            OpenIDConnectProvider,
        )

        self.assertIs(
            OpenIDConnectProvider.oauth2_adapter_class, LibrePhotosOIDCAdapter
        )

    @override_config(OIDC_ENABLED=True)
    @override_settings(FRONTEND_BASE_URL="")
    def test_login_refuses_when_public_url_is_unknown(self):
        """Better a named error than an opaque failure at the provider."""
        # HTTP_HOST=backend reproduces what the proxy actually sends.
        resp = self.client.get(
            "/api/accounts/oidc/keycloak/login/", HTTP_HOST="backend"
        )

        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp["Location"], "/login?sso_error=public_url_not_configured")


class OidcKillSwitchTest(TestCase):
    """OIDC_ENABLED has to disable the flow, not just hide the button."""

    def setUp(self):
        _make_social_app()

    @override_config(OIDC_ENABLED=False)
    @override_settings(FRONTEND_BASE_URL="https://photos.example.com")
    def test_login_endpoint_is_gone_when_disabled(self):
        resp = self.client.get("/api/accounts/oidc/keycloak/login/")
        self.assertEqual(resp.status_code, 404)

    @override_config(OIDC_ENABLED=False)
    def test_callback_endpoint_is_gone_when_disabled(self):
        resp = self.client.get(CALLBACK_PATH, {"code": "x", "state": "y"})
        self.assertEqual(resp.status_code, 404)

    @override_config(OIDC_ENABLED=True)
    @override_settings(FRONTEND_BASE_URL="https://photos.example.com")
    def test_unknown_provider_is_a_404_not_a_crash(self):
        resp = self.client.get("/api/accounts/oidc/nosuchprovider/login/")
        self.assertEqual(resp.status_code, 404)


@override_config(OIDC_ENABLED=True)
@override_settings(FRONTEND_BASE_URL="https://photos.example.com")
class ProviderErrorRedirectTest(TestCase):
    """Failures inside allauth's callback land on our login page, not allauth's."""

    def setUp(self):
        _make_social_app()

    def _stash_state(self):
        """Start a real login, which stashes the state in the session, and
        return the state the provider would echo back.

        Goes through the login view rather than writing the session, because
        how allauth stores states changes between releases.
        """
        with patch.object(
            LibrePhotosOIDCAdapter,
            "openid_config",
            new_callable=PropertyMock,
            return_value={
                "authorization_endpoint": "https://idp.example.com/auth",
                "token_endpoint": "https://idp.example.com/token",
                "userinfo_endpoint": "https://idp.example.com/userinfo",
            },
        ):
            resp = self.client.get("/api/accounts/oidc/keycloak/login/")
        self.assertEqual(resp.status_code, 302)
        return parse_qs(urlsplit(resp["Location"]).query)["state"][0]

    def test_cancel_at_the_provider_redirects_with_provider_cancelled(self):
        state = self._stash_state()

        with self.assertLogs("api.accounts.adapters", "WARNING"):
            resp = self.client.get(
                CALLBACK_PATH, {"error": "access_denied", "state": state}
            )

        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp["Location"], "/login?sso_error=provider_cancelled")

    def test_wrong_state_redirects_with_provider_error_and_logs_why(self):
        self._stash_state()

        with self.assertLogs("api.accounts.adapters", "WARNING") as logs:
            resp = self.client.get(CALLBACK_PATH, {"code": "x", "state": "forged"})

        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp["Location"], "/login?sso_error=provider_error")
        self.assertIn("state", "\n".join(logs.output))

    def test_other_provider_error_redirects_with_provider_error(self):
        state = self._stash_state()

        with self.assertLogs("api.accounts.adapters", "WARNING") as logs:
            resp = self.client.get(
                CALLBACK_PATH,
                {
                    "error": "server_error",
                    "error_description": "IdP is down",
                    "state": state,
                },
            )

        self.assertEqual(resp["Location"], "/login?sso_error=provider_error")
        self.assertIn("IdP is down", "\n".join(logs.output))

    def test_token_exchange_failure_redirects_and_logs_the_exception(self):
        state = self._stash_state()

        with (
            # get_client would fetch the IdP's discovery document.
            patch.object(LibrePhotosOIDCAdapter, "get_client"),
            patch.object(
                LibrePhotosOIDCAdapter,
                "get_access_token_data",
                side_effect=OAuth2Error("invalid_grant"),
            ),
            self.assertLogs("api.accounts.adapters", "WARNING") as logs,
        ):
            resp = self.client.get(CALLBACK_PATH, {"code": "x", "state": state})

        self.assertEqual(resp["Location"], "/login?sso_error=provider_error")
        self.assertIn("invalid_grant", "\n".join(logs.output))

    def test_unreachable_provider_redirects_with_provider_unreachable(self):
        refused = requests.ConnectionError("Connection refused")
        with (
            patch.object(
                LibrePhotosOIDCAdapter,
                "openid_config",
                new_callable=PropertyMock,
                side_effect=refused,
            ),
            self.assertLogs("api.views.sso", "WARNING") as logs,
        ):
            resp = self.client.get("/api/accounts/oidc/keycloak/login/")

        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp["Location"], "/login?sso_error=provider_unreachable")
        self.assertIn("Connection refused", "\n".join(logs.output))
        self.assertFalse(
            any(record.levelno >= logging.ERROR for record in logs.records)
        )

    def test_a_discovery_error_answer_redirects_with_provider_error(self):
        answer = requests.Response()
        answer.status_code = 404
        not_found = requests.HTTPError("404 Client Error: Not Found", response=answer)
        with (
            patch.object(
                LibrePhotosOIDCAdapter,
                "openid_config",
                new_callable=PropertyMock,
                side_effect=not_found,
            ),
            self.assertLogs("api.views.sso", "WARNING") as logs,
        ):
            resp = self.client.get("/api/accounts/oidc/keycloak/login/")

        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp["Location"], "/login?sso_error=provider_error")
        self.assertIn("404 Client Error", "\n".join(logs.output))


class SSOConfigViewTest(TestCase):
    """What the login screen is told, and that it can ask without a token."""

    def setUp(self):
        self.client = APIClient()

    @override_config(OIDC_ENABLED=False)
    def test_disabled_when_flag_off(self):
        _make_social_app()
        resp = self.client.get(CONFIG_URL)
        self.assertEqual(resp.status_code, 200)
        self.assertFalse(resp.json()["enabled"])

    @override_config(OIDC_ENABLED=True)
    def test_not_enabled_without_a_configured_provider(self):
        resp = self.client.get(CONFIG_URL)
        self.assertFalse(resp.json()["enabled"])
        self.assertEqual(resp.json()["providers"], [])

    @override_config(OIDC_ENABLED=True, OIDC_BUTTON_LABEL="Sign in with Keycloak")
    def test_lists_provider_when_enabled(self):
        _make_social_app()

        body = self.client.get(CONFIG_URL).json()

        self.assertTrue(body["enabled"])
        self.assertEqual(body["label"], "Sign in with Keycloak")
        self.assertEqual(
            body["providers"],
            [
                {
                    "id": "keycloak",
                    "name": "Keycloak",
                    "login_url": "/api/accounts/oidc/keycloak/login/",
                }
            ],
        )

    @override_config(OIDC_ENABLED=True)
    def test_skips_a_provider_not_attached_to_this_site(self):
        """allauth looks providers up per site, so a click on this one would 404."""
        _make_social_app()
        other = _make_social_app(provider_id="authentik", name="Authentik")
        other.sites.clear()

        body = self.client.get(CONFIG_URL).json()

        self.assertEqual([p["id"] for p in body["providers"]], ["keycloak"])

    @override_config(OIDC_ENABLED=True)
    def test_not_enabled_when_no_provider_is_attached_to_this_site(self):
        _make_social_app().sites.clear()

        body = self.client.get(CONFIG_URL).json()

        self.assertFalse(body["enabled"])
        self.assertEqual(body["providers"], [])

    @override_config(OIDC_ENABLED=True)
    def test_reveals_no_secrets(self):
        _make_social_app()
        self.assertNotIn("s3cret", self.client.get(CONFIG_URL).content.decode())


class JWTBridgeTest(TestCase):
    """sso_finish is what makes an external login a LibrePhotos credential."""

    def setUp(self):
        self.user = create_test_user(username="ssouser", email="sso@example.com")

    def test_unauthenticated_request_mints_nothing(self):
        resp = self.client.get(FINISH_URL)

        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp["Location"], "/login?sso_error=not_authenticated")
        self.assertNotIn("access", resp.cookies)
        self.assertNotIn("jwt", resp.cookies)

    def test_authenticated_request_sets_usable_tokens(self):
        self.client.force_login(self.user)

        resp = self.client.get(FINISH_URL)

        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp["Location"], "/")
        for name in ("access", "refresh", "jwt"):
            self.assertIn(name, resp.cookies, f"{name} cookie not set")

        access = resp.cookies["access"].value
        self.assertEqual(int(AccessToken(access)["user_id"]), self.user.pk)
        # The web sends `access` as a bearer header and media requests send
        # `jwt`; they carry the same token.
        self.assertEqual(resp.cookies["jwt"].value, access)

    def test_the_allauth_session_does_not_outlive_the_handoff(self):
        """Otherwise every SSO login leaves a second, session-based auth path."""
        self.client.force_login(self.user)

        resp = self.client.get(FINISH_URL)

        self.assertNotIn("_auth_user_id", self.client.session)
        # Django signals the drop by expiring the cookie.
        self.assertEqual(resp.cookies["sessionid"].value, "")

    def test_minted_token_carries_no_privilege_it_should_not(self):
        self.client.force_login(self.user)

        access = self.client.get(FINISH_URL).cookies["access"].value

        self.assertFalse(AccessToken(access).get("is_admin", False))


class AdapterLinkingPolicyTest(TestCase):
    """Who an SSO login is allowed to become."""

    def setUp(self):
        _make_social_app()
        self.adapter = SSOSocialAccountAdapter()
        self.request = _request()

    def _run(self, sociallogin):
        return _bounce_reason(self.adapter, self.request, sociallogin)

    def test_verified_email_links_to_the_matching_account(self):
        user = create_test_user(
            username="alice", email="sso@example.com", email_trusted=True
        )
        sociallogin = _make_social_login(email="sso@example.com", verified=True)

        self.assertIsNone(self._run(sociallogin))
        self.assertEqual(sociallogin.user.pk, user.pk)

    def test_unverified_email_cannot_claim_an_existing_account(self):
        """The account-takeover guard: anyone can register an address at some IdP."""
        create_test_user(username="alice", email="sso@example.com")
        sociallogin = _make_social_login(email="sso@example.com", verified=False)

        self.assertEqual(self._run(sociallogin), "email_not_verified")

    def test_email_match_is_case_insensitive(self):
        user = create_test_user(
            username="alice", email="Alice@Example.com", email_trusted=True
        )
        sociallogin = _make_social_login(email="alice@example.com", verified=True)

        self.assertIsNone(self._run(sociallogin))
        self.assertEqual(sociallogin.user.pk, user.pk)

    @override_config(OIDC_ALLOW_SIGNUP=False)
    def test_unknown_email_is_refused_when_signup_is_off(self):
        sociallogin = _make_social_login(email="nobody@example.com", verified=True)

        self.assertEqual(self._run(sociallogin), "signup_disabled")

    @override_config(OIDC_ALLOW_SIGNUP=False)
    def test_ambiguous_email_never_links(self):
        """Two accounts share the address: linking either one is a guess."""
        create_test_user(username="alice", email="shared@example.com")
        create_test_user(username="bob", email="shared@example.com")
        sociallogin = _make_social_login(email="shared@example.com", verified=True)

        self.assertEqual(self._run(sociallogin), "email_ambiguous")

    def test_blank_idp_email_never_links(self):
        """Many LibrePhotos accounts have no email; none of them is a match."""
        create_test_user(username="alice", email="")
        sociallogin = _make_social_login(email="", verified=True)

        self.assertEqual(self._run(sociallogin), "signup_disabled")

    def test_already_linked_account_skips_the_policy(self):
        user = create_test_user(username="alice", email="sso@example.com")
        SocialAccount.objects.create(user=user, provider="keycloak", uid="idp-sub-1")
        sociallogin = _make_social_login(email="other@example.com", verified=False)
        sociallogin.user = user
        sociallogin.account = SocialAccount.objects.get(uid="idp-sub-1")

        self.assertIsNone(self._run(sociallogin))

    def test_an_inactive_account_is_never_linked(self):
        """A deactivated account must not get an SSO identity attached: it
        would sign in as soon as an admin turned the account back on, and
        the link was made without anyone signing in to it."""
        create_test_user(username="alice", email="sso@example.com", is_active=False)
        sociallogin = _make_social_login(email="sso@example.com", verified=True)

        self.assertEqual(self._run(sociallogin), "account_inactive")
        self.assertFalse(SocialAccount.objects.exists())

    def test_an_identity_linked_to_an_inactive_account_does_not_sign_in(self):
        user = create_test_user(username="alice", email="sso@example.com")
        SocialAccount.objects.create(user=user, provider="keycloak", uid="idp-sub-1")
        User.objects.filter(pk=user.pk).update(is_active=False)
        user.refresh_from_db()
        sociallogin = _make_social_login(email="sso@example.com", verified=True)
        sociallogin.user = user
        sociallogin.account = SocialAccount.objects.get(uid="idp-sub-1")

        self.assertEqual(self._run(sociallogin), "account_inactive")


@override_config(OIDC_ALLOW_SIGNUP=True)
class AdapterOpenSignupPolicyTest(TestCase):
    """The policy with sign-ups over SSO really open (flag on, email configured).

    The linking tests above run with sign-up closed, where every refusal that
    falls through to the sign-up branch answers ``signup_disabled`` anyway; only
    with sign-up open does it matter which branch a login takes.
    """

    def setUp(self):
        _make_social_app()
        _configure_email()
        self.adapter = SSOSocialAccountAdapter()
        self.request = _request()

    def _run(self, sociallogin):
        return _bounce_reason(self.adapter, self.request, sociallogin)

    def test_ambiguous_email_is_refused_and_creates_nobody(self):
        """Open sign-up must not turn a shared address into a third account."""
        create_test_user(username="alice", email="shared@example.com")
        create_test_user(username="bob", email="shared@example.com")
        users_before = User.objects.count()
        sociallogin = _make_social_login(email="shared@example.com", verified=True)

        self.assertEqual(self._run(sociallogin), "email_ambiguous")
        self.assertEqual(User.objects.count(), users_before)

    def test_unknown_verified_email_may_sign_up(self):
        sociallogin = _make_social_login(email="nobody@example.com", verified=True)

        self.assertIsNone(self._run(sociallogin))

    def test_an_inactive_account_does_not_make_way_for_a_new_one(self):
        """Its email still names it: a sign-up would hand a second account
        to whoever holds the address."""
        create_test_user(username="alice", email="sso@example.com", is_active=False)
        users_before = User.objects.count()
        sociallogin = _make_social_login(email="sso@example.com", verified=True)

        self.assertEqual(self._run(sociallogin), "account_inactive")
        self.assertEqual(User.objects.count(), users_before)

    def test_unknown_unverified_email_cannot_sign_up(self):
        sociallogin = _make_social_login(email="nobody@example.com", verified=False)

        self.assertEqual(self._run(sociallogin), "email_not_verified")


class AdapterProvisioningTest(TestCase):
    """Provisioning needs both the admin's say-so and a meaningful email claim."""

    def setUp(self):
        self.adapter = SSOSocialAccountAdapter()
        self.request = _request()

    @override_config(OIDC_ALLOW_SIGNUP=True)
    def test_signup_stays_closed_while_email_is_unconfigured(self):
        """Without email configured a "verified" claim cannot be trusted."""
        self.assertFalse(self.adapter.is_open_for_signup(self.request, None))

    @override_config(OIDC_ALLOW_SIGNUP=False)
    def test_signup_stays_closed_when_the_admin_has_not_opted_in(self):
        _configure_email()
        self.assertFalse(self.adapter.is_open_for_signup(self.request, None))

    @override_config(OIDC_ALLOW_SIGNUP=True)
    def test_signup_opens_with_the_flag_and_email_configured(self):
        _configure_email()
        self.assertTrue(self.adapter.is_open_for_signup(self.request, None))

    def test_provisioned_user_is_never_privileged(self):
        """Notably also during first-time setup, when no superuser exists yet."""
        self.assertFalse(User.objects.filter(is_superuser=True).exists())
        sociallogin = _make_social_login(email="new@example.com", verified=True)
        sociallogin.user = User(username="newcomer", email="new@example.com")
        sociallogin.user.is_superuser = True
        sociallogin.user.is_staff = True

        user = self.adapter.save_user(self.request, sociallogin)

        self.assertFalse(user.is_superuser)
        self.assertFalse(user.is_staff)
        user.refresh_from_db()
        self.assertFalse(user.is_superuser)
        self.assertFalse(user.is_staff)

    def test_provisioned_user_gets_the_administrators_time_zone(self):
        create_test_user(is_admin=True, default_timezone="Asia/Tokyo")
        sociallogin = _make_social_login(email="new@example.com", verified=True)
        sociallogin.user = User(username="newcomer", email="new@example.com")

        user = self.adapter.save_user(self.request, sociallogin)

        self.assertEqual("Asia/Tokyo", User.objects.get(pk=user.pk).default_timezone)


class AllauthSurfaceTest(TestCase):
    """allauth is here to broker OIDC, not to add a second way to log in."""

    def test_allauth_local_auth_routes_are_not_exposed(self):
        for path in (
            "/api/accounts/signup/",
            "/api/accounts/password/reset/",
            "/api/accounts/password/change/",
            "/api/accounts/email/",
        ):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 404)

    def test_the_remaining_login_view_cannot_authenticate(self):
        resp = self.client.post(
            "/api/accounts/login/", {"login": "alice", "password": "hunter2"}
        )
        self.assertEqual(resp.status_code, 403)
