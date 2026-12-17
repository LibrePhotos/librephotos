from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0291_movie"),
    ]

    operations = [
        migrations.AddField(
            model_name="thumbnail",
            name="cut_version",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
    ]
