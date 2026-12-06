from django.db import migrations

NEVER_RUN_BEFORE = ("ppocrv6_tiny", "ppocrv6_medium")
ALWAYS_RUN_BEFORE = "ppocrv6_small"


def name_the_model_that_read_the_text(apps, schema_editor):
    apps.get_model("api", "PhotoOcr").objects.filter(
        engine__in=NEVER_RUN_BEFORE
    ).update(engine=ALWAYS_RUN_BEFORE)


def try_failed_photos_again(apps, schema_editor):
    apps.get_model("api", "Photo").objects.filter(ocr_failures__gt=0).update(
        ocr_failures=0
    )


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0267_thumbnail_render_version"),
    ]

    operations = [
        migrations.RunPython(
            name_the_model_that_read_the_text, migrations.RunPython.noop
        ),
        migrations.RunPython(try_failed_photos_again, migrations.RunPython.noop),
    ]
