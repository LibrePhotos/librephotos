"""The refresh token of a "Remember me" sign-in, and how long its cookies last.

A plain sign-in gets a refresh token for ``REFRESH_TOKEN_DAYS`` and session
cookies: closing the browser signs the user out. With "Remember me" (the
``remember_me`` flag of ``/api/auth/token/obtain/``) the refresh token lasts
``REMEMBER_ME_DAYS`` instead and carries a ``remember_until`` claim, the moment
it expires. simplejwt copies every claim but ``exp``/``iat``/``jti``/``token_type``
into the access tokens it mints from it, so each access token says how long
its session lasts. ``remembered_max_age`` reads that claim to give the ``jwt``
cookie a ``Max-Age``, on the sign-in and on every refresh, and the web does the
same for its ``access`` and ``refresh`` cookies (apps/frontend/src/api_client/authCookies.ts).
Nothing else stores the choice, so it cannot drift from the token.

The SSO bridge never sets the claim: single sign-on keeps session cookies.
"""

import datetime
from typing import Any, cast

from constance import config as site_config
from django.conf import settings
from django.contrib.auth.base_user import AbstractBaseUser
from django.db import transaction
from django.utils.crypto import constant_time_compare
from drf_spectacular.utils import extend_schema_serializer
from rest_framework import serializers
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken, Token
from rest_framework_simplejwt.utils import datetime_from_epoch

from api.accounts.asking import is_still_here
from api.models import User

REMEMBER_UNTIL_CLAIM = "remember_until"
PASSWORD_CLAIM = "password_fingerprint"
SESSION_UNTIL_CLAIM = "session_until"
SIGNED_IN_CLAIM = "signed_in_at"
SESSION_CLAIM = "sign_in_id"


def remember_me_days() -> int:
    """Days a "Remember me" sign-in lasts; 0 turns the option off."""
    return max(0, int(settings.REMEMBER_ME_DAYS))


class RememberMeRefreshToken(RefreshToken):
    """A refresh token that lasts ``REMEMBER_ME_DAYS`` and says so in a claim.

    The lifetime is set while the token is built, before ``for_user`` records
    it as an outstanding token, so the blacklist knows its real expiry.
    """

    def __init__(self, token: Token | None = None, verify: bool = True) -> None:
        super().__init__(token, verify)
        if token is None:
            self.set_exp(
                from_time=self.current_time,
                lifetime=datetime.timedelta(days=remember_me_days()),
            )
            self[REMEMBER_UNTIL_CLAIM] = self["exp"]


def remembered_max_age(access: str) -> int | None:
    """Seconds the auth cookies of ``access`` should last, or None for session cookies.

    None when the token has no ``remember_until`` claim (a plain or SSO
    sign-in) or cannot be read; never negative.
    """
    try:
        # simplejwt annotates the encoded token as ``Token``, but Token.__init__
        # takes the encoded string and decodes it.
        remember_until = AccessToken(cast(Token, access)).get(REMEMBER_UNTIL_CLAIM)
    except TokenError:
        return None
    if not isinstance(remember_until, int):
        return None
    now = datetime.datetime.now(tz=datetime.UTC)
    return max(0, remember_until - int(now.timestamp()))


def _token_class(remember: bool, until: int | None) -> type[RefreshToken]:
    if until is None:
        return RememberMeRefreshToken if remember else RefreshToken

    class RenewedRefreshToken(RefreshToken):
        def __init__(self, token: Token | None = None, verify: bool = True) -> None:
            super().__init__(token, verify)
            if token is None:
                self["exp"] = until
                if remember:
                    self[REMEMBER_UNTIL_CLAIM] = until

    return RenewedRefreshToken


def session_token_for(
    user: User,
    remember: bool = False,
    until: int | None = None,
    signed_in_at: int | None = None,
) -> RefreshToken:
    token = _token_class(remember, until).for_user(user)
    token["name"] = user.get_username()
    token["is_admin"] = user.is_superuser
    token["first_name"] = user.first_name
    token["last_name"] = user.last_name
    token["scan_directory"] = user.scan_directory
    token["confidence"] = user.confidence
    token["semantic_search_topk"] = user.semantic_search_topk
    if site_config.NEXTCLOUD_ENABLED:
        token["nextcloud_server_address"] = user.nextcloud_server_address
        token["nextcloud_username"] = user.nextcloud_username
    token[PASSWORD_CLAIM] = user.get_session_auth_hash()
    token[SESSION_UNTIL_CLAIM] = token["exp"]
    token[SIGNED_IN_CLAIM] = signed_in_at or int(token.current_time.timestamp())
    token[SESSION_CLAIM] = str(token["jti"])
    return token


def sign_in_of(auth: object) -> str:
    if not isinstance(auth, Token):
        return "unknown"
    session = auth.get(SESSION_CLAIM, auth.get(SIGNED_IN_CLAIM))
    return "unknown" if session is None else str(session)


def fingerprint_matches(token: Token, user: AbstractBaseUser) -> bool:
    fingerprint = token.get(PASSWORD_CLAIM)
    return fingerprint is None or constant_time_compare(
        str(fingerprint), user.get_session_auth_hash()
    )


def session_still_valid(token: Token) -> bool:
    user = (
        User.objects.filter(pk=token.get(api_settings.USER_ID_CLAIM))
        .only("pk", "password")
        .first()
    )
    return (
        user is not None
        and fingerprint_matches(token, user)
        and is_still_here(user, sign_in_of(token))
    )


def rotated_session(old: RefreshToken) -> dict[str, str]:
    user = User.objects.get(pk=old.get(api_settings.USER_ID_CLAIM))
    with transaction.atomic():
        outstanding, _ = OutstandingToken.objects.get_or_create(
            jti=old[api_settings.JTI_CLAIM],
            defaults={
                "user": user,
                "created_at": old.current_time,
                "token": str(old),
                "expires_at": datetime_from_epoch(old["exp"]),
            },
        )
        _, created = BlacklistedToken.objects.get_or_create(token=outstanding)
    if not created:
        raise InvalidToken("This sign-in was renewed already.")
    signed_in_at = old.get(SIGNED_IN_CLAIM)
    renewed = session_token_for(
        user,
        remember=old.get(REMEMBER_UNTIL_CLAIM) is not None and remember_me_days() > 0,
        signed_in_at=signed_in_at if isinstance(signed_in_at, int) else None,
    )
    renewed[SESSION_CLAIM] = str(old.get(SESSION_CLAIM, renewed[SESSION_CLAIM]))
    return {"access": str(renewed.access_token), "refresh": str(renewed)}


@extend_schema_serializer(component_name="TokenRefreshAnswer")
class RefreshAnswerSerializer(serializers.Serializer[dict[str, str]]):
    access = serializers.CharField()
    refresh = serializers.CharField(
        required=False,
        help_text="Only when rotate was asked: the refresh token to use from now"
        " on. The one sent is blacklisted.",
    )


@extend_schema_serializer(component_name="TokenRefresh")
class PasswordCheckedRefreshSerializer(TokenRefreshSerializer):
    refresh = serializers.CharField(write_only=True)
    rotate = serializers.BooleanField(
        required=False,
        default=False,
        write_only=True,
        help_text="Renew the sign-in: answer a new refresh token as well and"
        " blacklist the one sent. For apps that keep the refresh token.",
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, str]:
        refresh = RefreshToken(cast(Token, attrs["refresh"]))
        if not session_still_valid(refresh):
            raise InvalidToken("This sign-in is no longer valid.")
        try:
            answer = super().validate(attrs)
            return rotated_session(refresh) if attrs.get("rotate") else answer
        except User.DoesNotExist as error:
            raise InvalidToken("This sign-in is no longer valid.") from error
