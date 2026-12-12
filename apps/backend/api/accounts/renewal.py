import datetime
from typing import Any, cast

from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema_serializer
from rest_framework import serializers
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import TokenBlacklistSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.state import token_backend
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import RefreshToken, Token
from rest_framework_simplejwt.utils import datetime_from_epoch

from api.accounts.tokens import (
    REMEMBER_UNTIL_CLAIM,
    RENEWABLE_CLAIM,
    SESSION_CLAIM,
    SIGNED_IN_CLAIM,
    PasswordCheckedRefreshSerializer,
    remember_me_days,
    session_still_valid,
    session_token_for,
    sign_in_of,
)
from api.models import SignInFamily, User

ROTATION_GRACE = datetime.timedelta(seconds=60)
ENDED = "This sign-in has ended. Sign in again."


class SignedRefreshToken(RefreshToken):
    def check_blacklist(self) -> None:
        return None


def is_renewable(token: Token) -> bool:
    return token.get(RENEWABLE_CLAIM) is True


def family_key(token: Token) -> str:
    sign_in = sign_in_of(token)
    return str(token[api_settings.JTI_CLAIM]) if sign_in == "unknown" else sign_in


def blacklisted_now(jti: str) -> bool:
    outstanding = OutstandingToken.objects.filter(jti=jti).first()
    if outstanding is None:
        return False
    _, created = BlacklistedToken.objects.get_or_create(token=outstanding)
    return created


def blacklist_token(token: Token, user: User | None) -> bool:
    outstanding, _ = OutstandingToken.objects.get_or_create(
        jti=token[api_settings.JTI_CLAIM],
        defaults={
            "user": user,
            "created_at": token.current_time,
            "token": str(token),
            "expires_at": datetime_from_epoch(token["exp"]),
        },
    )
    _, created = BlacklistedToken.objects.get_or_create(token=outstanding)
    return created


def end_family(family: SignInFamily) -> None:
    for jti in (family.current_jti, family.previous_jti):
        if jti:
            blacklisted_now(jti)
    family.ended = True
    family.successor = None
    family.save(update_fields=["ended", "successor"])


def forget_expired_families() -> None:
    SignInFamily.objects.filter(expires_at__lt=timezone.now()).delete()


def locked_family(token: Token, user: User) -> SignInFamily:
    family, _ = SignInFamily.objects.select_for_update().get_or_create(
        user=user,
        sign_in_id=family_key(token),
        defaults={
            "current_jti": str(token[api_settings.JTI_CLAIM]),
            "expires_at": datetime_from_epoch(token["exp"]),
        },
    )
    return family


def successor_of(old: Token, user: User) -> RefreshToken:
    signed_in_at = old.get(SIGNED_IN_CLAIM, old.get("iat"))
    renewed = session_token_for(
        user,
        remember=old.get(REMEMBER_UNTIL_CLAIM) is not None and remember_me_days() > 0,
        signed_in_at=signed_in_at if isinstance(signed_in_at, int) else None,
        renewable=True,
    )
    renewed[SESSION_CLAIM] = family_key(old)
    return renewed


def renew_family(family: SignInFamily, old: Token, user: User) -> RefreshToken:
    renewed = successor_of(old, user)
    family.previous_jti = str(old[api_settings.JTI_CLAIM])
    family.current_jti = str(renewed[api_settings.JTI_CLAIM])
    family.successor = dict(renewed.payload)
    family.rotated_at = timezone.now()
    family.expires_at = datetime_from_epoch(renewed["exp"])
    family.save()
    return renewed


def window_open(family: SignInFamily) -> bool:
    return (
        family.rotated_at is not None
        and timezone.now() - family.rotated_at <= ROTATION_GRACE
    )


def replayed_successor(family: SignInFamily) -> RefreshToken | None:
    if not window_open(family) or not isinstance(family.successor, dict):
        return None
    if BlacklistedToken.objects.filter(token__jti=family.current_jti).exists():
        return None
    return RefreshToken(cast(Token, token_backend.encode(family.successor)))


def rotated_session(old: Token) -> dict[str, str]:
    user = User.objects.get(pk=old.get(api_settings.USER_ID_CLAIM))
    if not user.is_active:
        raise InvalidToken(ENDED)
    jti = str(old[api_settings.JTI_CLAIM])
    forget_expired_families()
    renewed: RefreshToken | None = None
    with transaction.atomic():
        family = locked_family(old, user)
        if family.ended:
            pass
        elif jti == family.current_jti:
            if blacklist_token(old, user):
                renewed = renew_family(family, old, user)
        elif jti == family.previous_jti:
            renewed = replayed_successor(family)
            if renewed is None:
                end_family(family)
        else:
            end_family(family)
    if renewed is None:
        raise InvalidToken(ENDED)
    return {"access": str(renewed.access_token), "refresh": str(renewed)}


def refuse_reuse(token: Token) -> None:
    user = User.objects.filter(pk=token.get(api_settings.USER_ID_CLAIM)).first()
    if user is None:
        return
    jti = str(token[api_settings.JTI_CLAIM])
    with transaction.atomic():
        family = (
            SignInFamily.objects.select_for_update()
            .filter(user=user, sign_in_id=family_key(token))
            .first()
        )
        if family is None or family.ended or jti == family.current_jti:
            return
        if not (jti == family.previous_jti and window_open(family)):
            end_family(family)


def end_sign_in(token: Token) -> bool:
    user = User.objects.filter(pk=token.get(api_settings.USER_ID_CLAIM)).first()
    with transaction.atomic():
        ended_now = blacklist_token(token, user)
        if is_renewable(token) and user is not None:
            family = locked_family(token, user)
            if not family.ended:
                end_family(family)
    return ended_now


@extend_schema_serializer(component_name="TokenRefreshAnswer")
class RefreshAnswerSerializer(serializers.Serializer[dict[str, str]]):
    access = serializers.CharField()
    refresh = serializers.CharField(
        required=False,
        help_text="Only when rotate was asked for a renewable sign-in: the refresh"
        " token to use from now on. The one sent is blacklisted.",
    )


@extend_schema_serializer(component_name="TokenRefresh")
class RenewingRefreshSerializer(PasswordCheckedRefreshSerializer):
    rotate = serializers.BooleanField(
        required=False,
        default=False,
        write_only=True,
        help_text="Renew the sign-in: answer a new refresh token as well and"
        " blacklist the one sent. Only for a sign-in that asked to be renewable;"
        " for any other it is a plain refresh.",
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, str]:
        signed = SignedRefreshToken(cast(Token, attrs["refresh"]))
        if not is_renewable(signed):
            return super().validate(attrs)
        if not session_still_valid(signed):
            raise InvalidToken("This sign-in is no longer valid.")
        try:
            if attrs.get("rotate"):
                return rotated_session(signed)
            return super().validate(attrs)
        except User.DoesNotExist as error:
            raise InvalidToken("This sign-in is no longer valid.") from error
        except TokenError:
            refuse_reuse(signed)
            raise


class SignInEndingSerializer(TokenBlacklistSerializer):
    def validate(self, attrs: dict[str, Any]) -> dict[Any, Any]:
        token = SignedRefreshToken(cast(Token, attrs["refresh"]))
        if not end_sign_in(token):
            raise TokenError("Token is blacklisted")
        return {}
