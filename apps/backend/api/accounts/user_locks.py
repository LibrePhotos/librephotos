from collections.abc import Iterable

from rest_framework.exceptions import AuthenticationFailed

from api.models import User


class AccountGoneError(AuthenticationFailed):
    default_detail = "User not found"
    default_code = "user_not_found"


def lock_users(user_ids: Iterable[int | None]) -> set[int]:
    wanted = {pk for pk in user_ids if pk is not None}
    return set(
        User.objects.select_for_update(no_key=True)
        .filter(pk__in=wanted)
        .order_by("pk")
        .values_list("pk", flat=True)
    )


def lock_account(user: User) -> None:
    if user.pk not in lock_users([user.pk]):
        raise AccountGoneError
