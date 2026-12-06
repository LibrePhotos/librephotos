from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0265_unique_person_name"),
    ]

    operations = [
        migrations.AddField(
            model_name="uploadfollowupstate",
            name="photos_added_requests",
            field=models.PositiveBigIntegerField(default=0),
        ),
    ]
