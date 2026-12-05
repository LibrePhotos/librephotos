from collections.abc import Iterable

from django.contrib.auth.hashers import check_password
from django.db import transaction
from django.http import HttpRequest, HttpResponseBase
from django.utils import timezone
from rest_framework.exceptions import NotFound
from rest_framework.request import Request
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import Token

from api.accounts.cookies import set_auth_cookies
from api.accounts.tokens import (
    REMEMBER_UNTIL_CLAIM,
    SESSION_UNTIL_CLAIM,
    SIGNED_IN_CLAIM,
    remember_me_days,
    remembered_max_age,
    session_token_for,
)
from api.drf.exceptions import Conflict
from api.models import User

MIN_PASSWORD_LENGTH = 3


def set_new_password(user: User, raw_password: str) -> bool:
    if check_password(raw_password, user.password):
        return False
    user.set_password(raw_password)
    return True


def end_sessions(user: User) -> None:
    tokens = OutstandingToken.objects.filter(
        user_id=user.pk,
        expires_at__gt=timezone.now(),
        blacklistedtoken__isnull=True,
    )
    BlacklistedToken.objects.bulk_create(
        [BlacklistedToken(token_id=pk) for pk in tokens.values_list("pk", flat=True)],
        ignore_conflicts=True,
    )


def save_user_fields(
    user: User, fields: Iterable[str], expected_password: str | None = None
) -> None:
    names = list(dict.fromkeys(fields))
    if not names:
        return
    with transaction.atomic():
        if expected_password is not None:
            stored = (
                User.objects.select_for_update()
                .filter(pk=user.pk)
                .values_list("password", flat=True)
                .first()
            )
            if stored is None:
                raise NotFound("This user no longer exists.")
            if stored != expected_password:
                raise Conflict(
                    "The password changed while this change was being made. "
                    "Sign in again and retry.",
                    code="password_changed",
                )
        try:
            user.save(update_fields=[*names, "last_modified"])
        except User.NotUpdated as error:
            raise NotFound("This user no longer exists.") from error
        if "password" in names:
            end_sessions(user)


def renew_session(
    request: HttpRequest | Request, response: HttpResponseBase, user: User
) -> None:
    auth = getattr(request, "auth", None)
    claims: Token | dict[str, object] = auth if isinstance(auth, Token) else {}
    remember_until = claims.get(REMEMBER_UNTIL_CLAIM)
    session_until = claims.get(SESSION_UNTIL_CLAIM, remember_until)
    signed_in_at = claims.get(SIGNED_IN_CLAIM)
    refresh = session_token_for(
        user,
        remember=remember_until is not None and remember_me_days() > 0,
        until=session_until if isinstance(session_until, int) else None,
        signed_in_at=signed_in_at if isinstance(signed_in_at, int) else None,
    )
    access = str(refresh.access_token)
    set_auth_cookies(
        response,
        request,
        access=access,
        refresh=str(refresh),
        max_age=remembered_max_age(access),
    )
