import django.db.models.deletion
from constance import settings as constance_settings
from constance.codecs import loads
from django.conf import settings
from django.db import connection, migrations, models

FACE_MODEL = "FACE_RECOGNITION_MODEL"


def face_model_before_the_upgrade():
    default = settings.CONSTANCE_CONFIG[FACE_MODEL][0]
    if "constance_constance" not in connection.introspection.table_names():
        return default
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT value FROM constance_constance WHERE key = %s",
            [f"{constance_settings.DATABASE_PREFIX}{FACE_MODEL}"],
        )
        row = cursor.fetchone()
    try:
        stored = loads(row[0]) if row and row[0] else default
    except (TypeError, ValueError):
        return default
    return str(stored)[:64]


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0293_photo_book"),
        ("constance", "0003_drop_pickle"),
    ]

    operations = [
        migrations.CreateModel(
            name="NameMatching",
            fields=[
                (
                    "user",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        primary_key=True,
                        related_name="name_matching",
                        serialize=False,
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                ("requests", models.PositiveBigIntegerField(default=0)),
            ],
        ),
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.AddField(
                    model_name="face",
                    name="encoded_by",
                    field=models.CharField(
                        blank=True,
                        default=face_model_before_the_upgrade,
                        max_length=64,
                    ),
                ),
            ],
            state_operations=[
                migrations.AddField(
                    model_name="face",
                    name="encoded_by",
                    field=models.CharField(blank=True, default="", max_length=64),
                ),
            ],
        ),
        migrations.CreateModel(
            name="NameSuggestion",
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
                ("similarity", models.FloatField()),
                (
                    "face",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="name_suggestion",
                        to="api.face",
                    ),
                ),
                (
                    "source_person",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="name_suggestions",
                        to="api.person",
                    ),
                ),
            ],
        ),
        migrations.CreateModel(
            name="NameRejection",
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
                (
                    "face",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="name_rejections",
                        to="api.face",
                    ),
                ),
                (
                    "source_person",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="name_rejections",
                        to="api.person",
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("face", "source_person"), name="name_rejection_once"
                    )
                ],
            },
        ),
        migrations.CreateModel(
            name="NameShare",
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
                ("everyone", models.BooleanField(default=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "groups",
                    models.ManyToManyField(
                        blank=True, related_name="name_shares", to="api.persongroup"
                    ),
                ),
                (
                    "owner",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="name_shares_given",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "recipient",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="name_shares_received",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "ordering": ("created_at", "id"),
                "constraints": [
                    models.UniqueConstraint(
                        fields=("owner", "recipient"), name="name_share_once_per_pair"
                    ),
                    models.CheckConstraint(
                        condition=models.Q(
                            ("recipient", models.F("owner")), _negated=True
                        ),
                        name="name_share_not_to_self",
                    ),
                ],
            },
        ),
    ]
