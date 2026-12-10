from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0278_user_show_memories_in_timeline"),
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
