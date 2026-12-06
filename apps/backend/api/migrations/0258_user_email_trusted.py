import string

from constance import settings as constance_settings
from constance.codecs import loads
from django.apps.registry import Apps
from django.conf import settings
from django.db import migrations, models
from django.db.backends.base.schema import BaseDatabaseSchemaEditor
from django.db.models import Q

ASCII_LOWER = str.maketrans(string.ascii_uppercase, string.ascii_lowercase)
REGISTRATION = "ALLOW_REGISTRATION"


def normalized(email: str) -> str:
    return email.strip().translate(ASCII_LOWER)


def verified_at_an_idp(apps: Apps) -> set[tuple[int, str]]:
    EmailAddress = apps.get_model("account", "EmailAddress")
    SocialAccount = apps.get_model("socialaccount", "SocialAccount")
    verified = {
        (user_id, normalized(email))
        for user_id, email in EmailAddress.objects.filter(verified=True).values_list(
            "user_id", "email"
        )
    }
    for user_id, extra_data in SocialAccount.objects.values_list(
        "user_id", "extra_data"
    ):
        if not isinstance(extra_data, dict):
            continue
        email = extra_data.get("email")
        if extra_data.get("email_verified") is True and isinstance(email, str):
            verified.add((user_id, normalized(email)))
    return verified


def registration_is_open(apps: Apps) -> bool:
    default = bool(settings.CONSTANCE_CONFIG[REGISTRATION][0])
    try:
        Constance = apps.get_model("constance", "Constance")
    except LookupError:
        return default
    stored = (
        Constance.objects.filter(key=f"{constance_settings.DATABASE_PREFIX}{REGISTRATION}")
        .values_list("value", flat=True)
        .first()
    )
    if stored is None:
        return default
    try:
        return bool(loads(stored))
    except (TypeError, ValueError):
        return True


def existing_trusted_ids(apps: Apps) -> set[int]:
    User = apps.get_model("api", "User")
    with_email = User.objects.exclude(email="")
    if not registration_is_open(apps):
        return set(with_email.values_list("pk", flat=True))
    admins = with_email.filter(Q(is_staff=True) | Q(is_superuser=True))
    trusted = set(admins.values_list("pk", flat=True))
    verified = verified_at_an_idp(apps)
    for pk, email in with_email.values_list("pk", "email"):
        if (pk, normalized(email)) in verified:
            trusted.add(pk)
    return trusted


def trust_existing_emails(apps: Apps, schema_editor: BaseDatabaseSchemaEditor) -> None:
    User = apps.get_model("api", "User")
    User.objects.filter(pk__in=existing_trusted_ids(apps)).update(email_trusted=True)


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0249_job_claimed_by_task"),
        ("account", "0009_emailaddress_unique_primary_email"),
        ("socialaccount", "0006_alter_socialaccount_extra_data"),
        ("constance", "0003_drop_pickle"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="email_trusted",
            field=models.BooleanField(default=False),
        ),
        migrations.RunPython(trust_existing_emails, migrations.RunPython.noop),
    ]
