from __future__ import annotations

from allauth.socialaccount.models import SocialAccount
from constance import config as site_config
from django.contrib.auth.base_user import AbstractBaseUser

from api.runtime import own_computer


def asks_each_time(user: AbstractBaseUser) -> bool:
    return (
        own_computer.current() is not None
        and not user.has_usable_password()
        and bool(site_config.ASK_EACH_TIME)
        and not SocialAccount.objects.filter(user_id=user.pk).exists()
    )


def is_still_here(user: AbstractBaseUser, session: str) -> bool:
    own = own_computer.current()
    if own is None or not asks_each_time(user):
        return True
    return own.presence.goes_on(session)
