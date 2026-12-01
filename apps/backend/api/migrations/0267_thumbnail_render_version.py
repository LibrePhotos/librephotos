from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0266_upload_followup_photos_added_requests"),
    ]

    operations = [
        migrations.AddField(
            model_name="thumbnail",
            name="render_version",
            field=models.PositiveIntegerField(db_default=0, default=0),
        ),
        migrations.AddField(
            model_name="thumbnail",
            name="rendered_version",
            field=models.PositiveIntegerField(db_default=0, default=0),
        ),
    ]
