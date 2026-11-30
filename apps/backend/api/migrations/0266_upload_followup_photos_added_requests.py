from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0264_library_mount"),
    ]

    operations = [
        migrations.AddField(
            model_name="uploadfollowupstate",
            name="photos_added_requests",
            field=models.PositiveBigIntegerField(default=0),
        ),
    ]
