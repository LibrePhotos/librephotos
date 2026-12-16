from api.models import User


def admins_time_zone() -> str:
    zone = (
        User.objects.filter(is_superuser=True, is_active=True)
        .order_by("pk")
        .values_list("default_timezone", flat=True)
        .first()
    )
    return zone or "UTC"
