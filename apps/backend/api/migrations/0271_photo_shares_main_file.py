from django.db import migrations, models
from django.db.models import Exists, OuterRef


def mark_the_shared_files_of_deleted_users(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")
    photos = apps.get_model("api", "Photo").objects.filter(
        owner__username="deleted", main_file__isnull=False
    )
    first = photos.filter(main_file=OuterRef("main_file"), pk__lt=OuterRef("pk"))
    photos.filter(Exists(first)).update(shares_main_file=True)


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0270_thumbnail_unrendered_turn"),
    ]

    operations = [
        migrations.RunSQL(
            "DROP INDEX IF EXISTS one_photo_per_main_file", migrations.RunSQL.noop
        ),
        migrations.AddField(
            model_name="photo",
            name="shares_main_file",
            field=models.BooleanField(db_default=False, default=False),
        ),
        migrations.RunPython(
            mark_the_shared_files_of_deleted_users, migrations.RunPython.noop
        ),
        migrations.AddConstraint(
            model_name="photo",
            constraint=models.UniqueConstraint(
                condition=models.Q(main_file__isnull=False, shares_main_file=False),
                fields=("owner", "main_file"),
                name="one_photo_per_main_file",
            ),
        ),
    ]
