import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0261_staged_deletion"),
    ]

    operations = [
        migrations.CreateModel(
            name="PendingMove",
            fields=[
                (
                    "id",
                    models.AutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("indexed", models.JSONField(default=list)),
                ("holder", models.UUIDField()),
                (
                    "holder_host",
                    models.CharField(blank=True, default="", max_length=255),
                ),
                ("held_until", models.DateTimeField()),
                (
                    "photo",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="pending_move",
                        to="api.photo",
                    ),
                ),
            ],
            options={
                "verbose_name": "Pending Move",
                "verbose_name_plural": "Pending Moves",
            },
        ),
        migrations.CreateModel(
            name="PendingMoveFile",
            fields=[
                (
                    "id",
                    models.AutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("source", models.TextField()),
                ("dest", models.TextField(unique=True)),
                ("staging", models.TextField()),
                ("placeholder", models.JSONField(blank=True, null=True)),
                (
                    "move",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="files",
                        to="api.pendingmove",
                    ),
                ),
            ],
            options={
                "verbose_name": "Pending Move File",
                "verbose_name_plural": "Pending Move Files",
            },
        ),
    ]
