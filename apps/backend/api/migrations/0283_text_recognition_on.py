from constance.codecs import dumps
from django.db import migrations


def turn_on_where_never_used(apps, schema_editor):
    if apps.get_model("api", "PhotoOcr").objects.exists():
        return
    settings = apps.get_model("constance", "Constance").objects
    on = dumps("ppocrv6_small")
    off = [dumps("None"), dumps("none")]
    settings.filter(key="OCR_MODEL", value__in=off).update(value=on)
    if apps.get_model("api", "User").objects.exists():
        settings.get_or_create(key="OCR_MODEL", defaults={"value": on})


class Migration(migrations.Migration):
    dependencies = [
        ("constance", "0003_drop_pickle"),
        ("api", "0282_new_users_share_dates"),
    ]

    operations = [
        migrations.RunPython(turn_on_where_never_used, migrations.RunPython.noop),
    ]
