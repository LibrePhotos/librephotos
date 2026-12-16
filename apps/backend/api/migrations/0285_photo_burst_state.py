from django.db import migrations, models


def burst_state(**kwargs: object) -> models.PositiveSmallIntegerField:
    return models.PositiveSmallIntegerField(
        blank=True,
        choices=[(1, "Not looked at yet"), (2, "Unstacked by the user")],
        null=True,
        **kwargs,
    )


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0284_file_motion_checked"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.AddField("photo", "burst_state", burst_state()),
            ],
            state_operations=[
                migrations.AddField("photo", "burst_state", burst_state(default=1)),
            ],
        ),
    ]
