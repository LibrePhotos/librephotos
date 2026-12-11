import base64
import datetime
import hashlib
import time
from typing import NamedTuple, cast
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from django.conf import settings
from django.contrib.sessions.backends.base import SessionBase
from django.http import HttpResponseBase, HttpResponseRedirect
from django.utils.crypto import constant_time_compare
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import BlacklistMixin, Token

from api.accounts.tokens import PASSWORD_CLAIM, fingerprint_matches
from api.models import User

FLOW_KEY = "mobile_sso"
FLOW_SECONDS = 600
CHALLENGE_CLAIM = "code_challenge"
WEB_ERROR_PREFIX = "/login?sso_error="


class MobileFlow(NamedTuple):
    redirect_uri: str
    challenge: str


class HandoffCode(BlacklistMixin["HandoffCode"], Token):
    token_type = "mobile_sso_handoff"
    lifetime = datetime.timedelta(minutes=2)


class AppRedirect(HttpResponseRedirect):
    def __init__(self, url: str) -> None:
        self.allowed_schemes = [urlsplit(url).scheme]
        super().__init__(url)


LOOPBACK_HOST = "127.0.0.1"
LOOPBACK_PATH = "/sso"


def is_loopback_redirect(uri: str) -> bool:
    if not settings.DESKTOP_SSO_LOOPBACK:
        return False
    try:
        parts = urlsplit(uri)
        port = parts.port
    except ValueError:
        return False
    return (
        parts.scheme == "http"
        and parts.netloc == f"{LOOPBACK_HOST}:{port}"
        and port is not None
        and port > 0
        and parts.path == LOOPBACK_PATH
        and not parts.fragment
    )


def allowed_redirect(uri: str) -> bool:
    if is_loopback_redirect(uri):
        return True
    try:
        parts = urlsplit(uri)
    except ValueError:
        return False
    if not parts.scheme or parts.scheme in {"http", "https"}:
        return False
    for entry in settings.MOBILE_SSO_REDIRECTS:
        allowed = urlsplit(entry)
        if parts.scheme == allowed.scheme and (
            not allowed.netloc or parts.netloc == allowed.netloc
        ):
            return True
    return False


def challenge_of(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")


def remember_flow(session: SessionBase, redirect_uri: str, challenge: str) -> None:
    session[FLOW_KEY] = {
        "redirect_uri": redirect_uri,
        "challenge": challenge,
        "started": int(time.time()),
    }


def forget_flow(session: SessionBase) -> None:
    session.pop(FLOW_KEY, None)


def pending_flow(session: SessionBase) -> MobileFlow | None:
    stored = session.get(FLOW_KEY)
    if not isinstance(stored, dict):
        return None
    redirect_uri = stored.get("redirect_uri")
    challenge = stored.get("challenge")
    started = stored.get("started")
    if not (
        isinstance(redirect_uri, str)
        and isinstance(challenge, str)
        and isinstance(started, int)
    ):
        return None
    if time.time() - started > FLOW_SECONDS or not allowed_redirect(redirect_uri):
        return None
    return MobileFlow(redirect_uri, challenge)


def app_redirect(flow: MobileFlow, **params: str) -> AppRedirect:
    parts = urlsplit(flow.redirect_uri)
    query = urlencode([*parse_qsl(parts.query), *params.items()])
    return AppRedirect(urlunsplit(parts._replace(query=query, fragment="")))


def error_to_app(session: SessionBase, response: HttpResponseBase) -> HttpResponseBase:
    location = response.get("Location", "")
    flow = pending_flow(session)
    if flow is None or not location.startswith(WEB_ERROR_PREFIX):
        return response
    forget_flow(session)
    return app_redirect(flow, sso_error=location.removeprefix(WEB_ERROR_PREFIX))


def issue_code(user: User, flow: MobileFlow) -> str:
    code = HandoffCode.for_user(user)
    code[CHALLENGE_CLAIM] = flow.challenge
    code[PASSWORD_CLAIM] = user.get_session_auth_hash()
    return str(code)


def redeem_code(code: str, verifier: str) -> User | None:
    try:
        token = HandoffCode(cast(Token, code))
    except TokenError:
        return None
    jti = token[api_settings.JTI_CLAIM]
    outstanding = OutstandingToken.objects.filter(jti=jti).first()
    if outstanding is None:
        return None
    _, created = BlacklistedToken.objects.get_or_create(token=outstanding)
    if not created:
        return None
    if not constant_time_compare(
        challenge_of(verifier), str(token.get(CHALLENGE_CLAIM, ""))
    ):
        return None
    user = User.objects.filter(
        pk=token.get(api_settings.USER_ID_CLAIM), is_active=True
    ).first()
    if user is None or not fingerprint_matches(token, user):
        return None
    return user
