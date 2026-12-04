from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable, Iterator
from itertools import count
from typing import TYPE_CHECKING

from django.contrib.auth import get_user_model
from django.db.models import Q

if TYPE_CHECKING:
    from api.models import User


MAX_LENGTH = 150
PLACEHOLDER_ACCOUNT = "deleted"
NAMELESS = "user"
SPELLED_OUT = str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"})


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


def _accounts_called(name: str) -> list[User]:
    wanted = folded(" ".join(name.split()))
    if not wanted:
        return []
    users = get_user_model().objects.filter(is_active=True)
    called = [
        pk
        for pk, first, last in users.values_list("pk", "first_name", "last_name")
        if folded(" ".join(f"{first} {last}".split())) == wanted
    ]
    return list(users.filter(pk__in=called)) if len(called) == 1 else []


def accounts_to_sign_in(typed: str) -> list[User]:
    return accounts_named(typed) or _accounts_called(typed)


def sign_in_identity(typed: str) -> str:
    accounts = accounts_to_sign_in(typed.strip())
    return folded(accounts[0].username if accounts else typed.strip())


def active_account_named(username: str) -> User | None:
    return next((user for user in accounts_named(username) if user.is_active), None)


def _without_accent(letter: str) -> str:
    plain = unicodedata.normalize("NFKD", letter)[0]
    return plain if plain.isascii() else letter


def _sign_in_form(word: str) -> str:
    spelled = "".join(map(_without_accent, folded(word).translate(SPELLED_OUT)))
    return re.sub(r"[^\w-]+", "", spelled).strip("-_")


def _usernames_for(name: str) -> Iterator[str]:
    typed = name.split()
    without_titles = [word for word in typed if not word.endswith(".")] or typed
    words = [form for form in map(_sign_in_form, without_titles) if form]
    first = words[0] if words else NAMELESS
    yield first[:MAX_LENGTH]
    if len(words) > 1:
        yield ".".join(words)[:MAX_LENGTH]
    for number in count(2):
        ending = str(number)
        yield first[: MAX_LENGTH - len(ending)] + ending


def username_for(name: str, is_free: Callable[[str], bool]) -> str:
    return next(
        username
        for username in _usernames_for(name)
        if username != PLACEHOLDER_ACCOUNT and is_free(username)
    )


def is_taken(username: str, besides: User | None = None) -> bool:
    return any(user != besides for user in accounts_named(username))


def taken_message() -> str:
    return str(get_user_model()._meta.get_field("username").error_messages["unique"])
