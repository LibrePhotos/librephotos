from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0263_one_photo_per_main_file"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="library_mounts",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
