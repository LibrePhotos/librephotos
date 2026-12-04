from typing import Any

from django.contrib.auth.backends import ModelBackend
from django.http import HttpRequest

from api.accounts.usernames import accounts_to_sign_in
from api.models import User


class AnyCaseUsernameBackend(ModelBackend):
    def authenticate(
        self,
        request: HttpRequest | None,
        username: str | None = None,
        password: str | None = None,
        **kwargs: Any,
    ) -> User | None:
        if not username or not password:
            return None
        accounts = accounts_to_sign_in(username)
        for user in accounts:
            if user.check_password(password) and self.user_can_authenticate(user):
                return user
        if not accounts:
            User().set_password(password)
        return None
