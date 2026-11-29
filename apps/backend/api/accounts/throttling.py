"""Rate limits for the endpoints that accept credentials without a session.

The rates are the ``auth`` and ``token_refresh`` scopes of
``REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]`` (``AUTH_THROTTLE_RATE`` and
``TOKEN_REFRESH_THROTTLE_RATE``). Counters live in Django's default cache.
Without a ``CACHES`` setting that is a local-memory cache per process, so each
of the ``WEB_CONCURRENCY`` uvicorn workers counts on its own (a client can make
up to rate x workers attempts) and a restart starts every counter again.

``BasicAuthFailureThrottle`` is not a view throttle: the Basic authentication
class asks it before every password check and records each failed one, so a
script that authenticates every request with Basic is never slowed down.

The client is DRF's ``get_ident()``: with ``NUM_PROXIES`` set, the address the
nearest trusted proxy appended to ``X-Forwarded-For``, otherwise the TCP peer.
The bundled proxy appends it (``deploy/docker/proxy/nginx.conf``); without
that, every client would share the proxy's address and one bucket.
"""

from __future__ import annotations

import hashlib
from collections.abc import Mapping
from typing import TYPE_CHECKING

from django.contrib.auth import get_user_model
from rest_framework.request import Request
from rest_framework.throttling import SimpleRateThrottle, UserRateThrottle

if TYPE_CHECKING:
    # Only for annotations: DRF imports the authentication classes, which use
    # this module, while it is still importing rest_framework.views.
    from rest_framework.views import APIView


def account_ident(throttle: SimpleRateThrottle, request: Request, username: str) -> str:
    """The client address plus a digest of ``username``, for a throttle's cache key.

    allauth's backend matches usernames case-insensitively, so "Admin" and
    "admin" are the same account and share a counter. Hashed so the key stays
    short and free of characters a shared cache rejects.
    """
    account = hashlib.sha256(username.strip().casefold().encode()).hexdigest()
    return f"{throttle.get_ident(request)}:{account[:32]}"


class AuthRateThrottle(SimpleRateThrottle):
    """The ``auth`` scope, counted per client address."""

    scope = "auth"

    def get_cache_key(self, request: Request, view: APIView) -> str | None:
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class SignInRateThrottle(AuthRateThrottle):
    """The ``auth`` scope, counted per client address and username.

    Keyed on the username as well, clients that share an address (a household
    behind one router, or everyone if a proxy in front does not pass the client
    address on) only use up each other's attempts at the same account, and a
    flood of guesses at one account does not lock everyone else out.
    """

    counter: BasicAuthFailureThrottle | None = None

    def allow_request(self, request: Request, view: APIView) -> bool:
        data = request.data
        username = ""
        if isinstance(data, Mapping):
            username = str(data.get(get_user_model().USERNAME_FIELD) or "")
        self.counter = BasicAuthFailureThrottle(request, username)
        return self.counter.reserve()

    def wait(self) -> float | None:
        return self.counter.wait() if self.counter else None


class FailedCheckThrottle(SimpleRateThrottle):
    key = ""
    reserved = False

    def get_cache_key(self, request: Request, view: APIView) -> str | None:
        return self.key

    def reserve(self) -> bool:
        limit, duration = self.parse_rate(self.rate)
        if limit is None or duration is None:
            return True
        self.cache.add(f"{self.key}:since", self.timer(), duration)
        self.cache.add(self.key, 0, duration)
        try:
            attempts = self.cache.incr(self.key)
        except ValueError:
            self.cache.add(self.key, 1, duration)
            attempts = 1
        self.reserved = True
        return attempts <= limit

    def release(self) -> None:
        if not self.reserved:
            return
        self.reserved = False
        try:
            self.cache.decr(self.key)
        except ValueError:
            pass

    def wait(self) -> float | None:
        _, duration = self.parse_rate(self.rate)
        since = self.cache.get(f"{self.key}:since")
        if duration is None or not isinstance(since, float):
            return None
        return max(0.0, since + duration - self.timer())


class BasicAuthFailureThrottle(FailedCheckThrottle):
    scope = "auth"

    def __init__(self, request: Request, username: str) -> None:
        super().__init__()
        self.key = self.cache_format % {
            "scope": self.scope,
            "ident": account_ident(self, request, username),
        }


class CurrentPasswordFailureThrottle(FailedCheckThrottle):
    scope = "current_password"

    def __init__(self, user_id: int, session: str) -> None:
        super().__init__()
        digest = hashlib.sha256(session.encode()).hexdigest()[:32]
        self.key = self.cache_format % {
            "scope": self.scope,
            "ident": f"{user_id}:{digest}",
        }


class AccountPasswordFailureThrottle(FailedCheckThrottle):
    scope = "current_password_account"

    def __init__(self, user_id: int) -> None:
        super().__init__()
        self.key = self.cache_format % {"scope": self.scope, "ident": str(user_id)}


def current_password_throttles(
    user_id: int, session: str
) -> tuple[FailedCheckThrottle, ...]:
    return (
        CurrentPasswordFailureThrottle(user_id, session),
        AccountPasswordFailureThrottle(user_id),
    )


def reserve_attempt(
    throttles: tuple[FailedCheckThrottle, ...],
) -> FailedCheckThrottle | None:
    reserved: list[FailedCheckThrottle] = []
    for throttle in throttles:
        if not throttle.reserve():
            release_attempt(tuple(reserved))
            return throttle
        reserved.append(throttle)
    return None


def release_attempt(throttles: tuple[FailedCheckThrottle, ...]) -> None:
    for throttle in throttles:
        throttle.release()


class TokenRefreshRateThrottle(SimpleRateThrottle):
    """The ``token_refresh`` scope, counted per client address.

    Its own, higher rate: every open tab refreshes its access token every few
    minutes, and a refused refresh signs the web client out.
    """

    scope = "token_refresh"

    def get_cache_key(self, request: Request, view: APIView) -> str | None:
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }


class AlbumCommentRateThrottle(UserRateThrottle):
    """Writing comments and hearts in shared albums (#262), per signed-in user.

    Not a credential throttle: it keeps one member from flooding an album's
    threads. A fixed rate, so it needs no setting.
    """

    scope = "album_comment"
    rate = "30/minute"


class PublicGalleryRateThrottle(UserRateThrottle):
    """The public gallery's answers (#434): the ``public_gallery`` scope
    (``PUBLIC_GALLERY_THROTTLE_RATE``), per signed-in user and, for visitors
    without an account, per client address.

    Not a credential throttle: it keeps one client from walking the whole
    gallery's API in a loop. A visitor scrolling the timeline asks for a page
    of photos per day on screen, so the rate stays well above that.
    """

    scope = "public_gallery"


class BrowserErrorReportRateThrottle(UserRateThrottle):
    """The web app's error forwarder (#2938), per signed-in user.

    Not a credential throttle: it keeps one browser stuck in an error loop
    from pushing everyone else's reports out of the short saved list. A fixed
    rate, so it needs no setting.
    """

    scope = "browser_error_report"
    rate = "10/minute"
