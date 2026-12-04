from typing import Any

from django.contrib.auth.backends import ModelBackend
from django.http import HttpRequest

from api.accounts.usernames import MAX_NAMESAKES, account_to_sign_in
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
        checks = 0

        def is_theirs(user: User) -> bool:
            nonlocal checks
            checks += 1
            return user.check_password(password) and self.user_can_authenticate(user)

        user = account_to_sign_in(username, is_theirs)
        if user is None:
            for _ in range(checks, MAX_NAMESAKES):
                User().set_password(password)
        return user
