from collections.abc import Iterable

from api.models import User


def lock_users(user_ids: Iterable[int | None]) -> set[int]:
    wanted = {pk for pk in user_ids if pk is not None}
    return set(
        User.objects.select_for_update(no_key=True)
        .filter(pk__in=wanted)
        .order_by("pk")
        .values_list("pk", flat=True)
    )
