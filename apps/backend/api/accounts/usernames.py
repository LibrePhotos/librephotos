from __future__ import annotations

import unicodedata
from typing import TYPE_CHECKING

from django.contrib.auth import get_user_model
from django.db.models import Q

if TYPE_CHECKING:
    from api.models import User


MAX_LENGTH = 150


def folded(username: str) -> str:
    if len(username) > MAX_LENGTH:
        return username.lower()
    return unicodedata.normalize("NFKC", username).lower()


def new_username(typed: str) -> str:
    username = folded(typed)
    get_user_model()._meta.get_field("username").run_validators(username)
    return username


def accounts_named(username: str) -> list[User]:
    users = get_user_model().objects
    name = folded(username)
    alike = Q(username=username) | Q(username__iexact=name)
    if not name.isascii():
        alike |= Q(
            pk__in=[
                pk
                for pk, stored in users.values_list("pk", "username")
                if folded(stored) == name
            ]
        )
    return sorted(
        (user for user in users.filter(alike) if folded(user.username) == name),
        key=lambda user: (user.username != username, user.username != name, user.pk),
    )


def active_account_named(username: str) -> User | None:
    return next((user for user in accounts_named(username) if user.is_active), None)


def is_taken(username: str, besides: User | None = None) -> bool:
    return any(user != besides for user in accounts_named(username))


def taken_message() -> str:
    return str(get_user_model()._meta.get_field("username").error_messages["unique"])
