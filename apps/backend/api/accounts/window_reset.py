from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.utils.http import base36_to_int

from api.models import User

WINDOW_RESET_SECONDS = 60 * 60


def _made_at(token: str) -> int:
    return base36_to_int(token.partition("-")[0])


class WindowResetTokens(PasswordResetTokenGenerator):
    key_salt = "api.accounts.window_reset"

    def check_token(self, user: User | None, token: str | None) -> bool:
        if user is None or token is None or not super().check_token(user, token):
            return False
        return _made_at(self.make_token(user)) - _made_at(token) <= WINDOW_RESET_SECONDS


window_reset_tokens = WindowResetTokens()
