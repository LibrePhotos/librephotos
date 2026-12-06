"""The project's DRF authentication classes.

``ThrottledBasicAuthentication`` is DRF's Basic authentication with failed
password checks rate limited (see its docstring). Every view that accepts Basic
credentials names this class, never DRF's own.

``JWTCookieAuthentication`` is JWT authentication that also reads the ``jwt``
cookie. The web app calls the API with ``Authorization: Bearer``, but a browser
cannot put a header on an ``<img>``, a ``<video>`` or a download link. For those the
token endpoints (``CustomTokenObtainPairView``, ``CustomTokenRefreshView``, the
SSO bridge) also set the access token as a cookie named ``jwt``, and the views
that serve such requests read it. Its flags (HttpOnly, SameSite=Lax, Secure)
are set in api/accounts/cookies.py. The mobile client sends the same cookie on
uploads when it cannot rely on the header.

The cookie is ambient: the browser attaches it to requests another site
triggers, too. That is why ``JWTCookieAuthentication`` is not in
``DEFAULT_AUTHENTICATION_CLASSES`` and is only named by the views that need it
(media serving, which is read-only, and the chunked upload, which predates the
header and is ``csrf_exempt`` already).
"""

from typing import cast

from django.contrib.auth.base_user import AbstractBaseUser
from django.http import HttpRequest
from django.utils.translation import gettext_lazy as _
from rest_framework import HTTP_HEADER_ENCODING
from rest_framework.authentication import BasicAuthentication
from rest_framework.exceptions import AuthenticationFailed as DRFAuthenticationFailed
from rest_framework.exceptions import Throttled
from rest_framework.request import Request
from rest_framework_simplejwt.authentication import (
    AUTH_HEADER_TYPE_BYTES,
    AuthUser,
    JWTAuthentication,
)
from rest_framework_simplejwt.exceptions import AuthenticationFailed
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import Token

from api.accounts.asking import is_still_here
from api.accounts.throttling import BasicAuthFailureThrottle
from api.accounts.tokens import fingerprint_matches, sign_in_of
from api.accounts.usernames import is_only_one_called

JWT_COOKIE_NAME = "jwt"

_HEADER_TYPES = {header_type.lower() for header_type in AUTH_HEADER_TYPE_BYTES}


def ensure_still_signed_in(user: object, validated_token: Token) -> None:
    if not isinstance(user, AbstractBaseUser):
        return
    if not fingerprint_matches(validated_token, user):
        raise DRFAuthenticationFailed(
            "The password changed since this sign-in.", code="password_changed"
        )
    if not is_still_here(user, sign_in_of(validated_token)):
        raise DRFAuthenticationFailed(
            "Open LibrePhotos again to go on.", code="asks_again"
        )


class PasswordCheckedJWTAuthentication(JWTAuthentication):
    def authenticate(self, request: Request) -> tuple[AuthUser, Token] | None:
        result = super().authenticate(request)
        if result is None:
            return None
        user: object = result[0]
        ensure_still_signed_in(user, result[1])
        return cast(AuthUser, user), result[1]


class JWTCookieAuthentication(PasswordCheckedJWTAuthentication):
    """A bearer token from the header, else the access token in the cookie.

    The header wins: when it carries a bearer token the cookie is not looked
    at, and a bad header token fails the request exactly as it does with
    simplejwt's ``JWTAuthentication``.

    A cookie that cannot be used - expired, tampered with, a refresh token, a
    user who is gone or deactivated - authenticates nobody instead of failing
    the request. The browser keeps sending a stale cookie long after the access
    token in it expired, and a stale cookie must not turn a request that is
    allowed anonymously (a public photo, a shared album) into a 401. The view's
    permission checks then decide what an anonymous caller gets.
    """

    cookie_name = JWT_COOKIE_NAME

    def get_raw_token(self, header: bytes) -> bytes | None:
        """As simplejwt's, but the scheme is matched case-insensitively.

        RFC 7235 makes the scheme case-insensitive, and the upload endpoints
        always accepted ``bearer`` before they shared this class.
        """
        parts = header.split()
        if not parts or parts[0].lower() not in _HEADER_TYPES:
            return None
        if len(parts) != 2:
            raise AuthenticationFailed(
                str(_("Authorization header must contain two space-delimited values")),
                code="bad_authorization_header",
            )
        return parts[1]

    def header_token(self, request: HttpRequest) -> bytes | None:
        """The raw bearer token in ``Authorization``, or None.

        Reads META the way simplejwt's ``get_header`` does. That method is typed
        for DRF's ``Request``, and ``authenticate_strict`` gets a plain Django
        request from the chunked upload, which has the same META.
        """
        header = request.META.get(api_settings.AUTH_HEADER_NAME)
        if header is None:
            return None
        if isinstance(header, str):
            # Work around django test client oddness
            header = header.encode(HTTP_HEADER_ENCODING)
        return self.get_raw_token(header)

    def cookie_token(self, request: HttpRequest) -> bytes | None:
        """The raw token in the ``jwt`` cookie, or None when there is no cookie.

        An empty cookie is returned as ``b""``, not None: it was sent, it just
        cannot be used. The token is encoded here because simplejwt types its
        tokens as bytes; PyJWT encodes a str token the same way, so the decoded
        claims are unchanged.
        """
        value = request.COOKIES.get(self.cookie_name)
        return None if value is None else value.encode()

    def authenticate_token(self, raw_token: bytes) -> tuple[AuthUser, Token]:
        """``(user, validated_token)`` for ``raw_token``, or raise.

        Raises ``InvalidToken`` when the token itself is unusable and
        ``AuthenticationFailed`` when the user it names is missing or inactive.
        """
        validated_token = self.get_validated_token(raw_token)
        # simplejwt's get_user is typed for either user class, and mypy checks
        # this generic body once per class. Here it is always a model instance.
        user: object = self.get_user(validated_token)
        ensure_still_signed_in(user, validated_token)
        return cast(AuthUser, user), validated_token

    def authenticate(self, request: Request) -> tuple[AuthUser, Token] | None:
        raw_token = self.header_token(request)
        if raw_token is not None:
            return self.authenticate_token(raw_token)
        raw_token = self.cookie_token(request)
        if raw_token is None:
            return None
        try:
            return self.authenticate_token(raw_token)
        except DRFAuthenticationFailed:
            return None

    def authenticate_strict(
        self, request: HttpRequest
    ) -> tuple[AuthUser, Token] | None:
        """Like ``authenticate``, but an unusable cookie raises too.

        For callers outside DRF's view machinery that report bad credentials
        themselves (the chunked upload). Returns None when the request carries
        no token at all.
        """
        raw_token = self.header_token(request)
        if raw_token is None:
            raw_token = self.cookie_token(request)
        if raw_token is None:
            return None
        return self.authenticate_token(raw_token)


class ThrottledBasicAuthentication(BasicAuthentication):
    """``Authorization: Basic``, with failed password checks rate limited.

    Every request with Basic credentials is a password check, on any view that
    accepts them. Failures count against the sign-in budget of the client and
    account (``BasicAuthFailureThrottle``, the ``auth`` rate); once it is used
    up the request answers 429 without checking the password, until the window
    moves on. Successful checks are not counted, so a script that sends its
    credentials on every request keeps working at any pace.
    """

    def authenticate_credentials(
        self, userid: str, password: str, request: Request | None = None
    ) -> tuple[AbstractBaseUser, None]:
        if request is None:
            return super().authenticate_credentials(userid, password, request)
        throttle = BasicAuthFailureThrottle(request, userid)
        if not throttle.reserve():
            raise Throttled(wait=throttle.wait())
        authenticated = super().authenticate_credentials(userid, password, request)
        if is_only_one_called(userid, authenticated[0]):
            throttle.release()
        return authenticated
