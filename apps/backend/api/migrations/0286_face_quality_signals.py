from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0285_photo_burst_state"),
    ]

    operations = [
        migrations.AddField(
            model_name="face",
            name="det_score",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="face",
            name="relative_size",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="face",
            name="sharpness",
            field=models.FloatField(blank=True, null=True),
        ),
    ]
