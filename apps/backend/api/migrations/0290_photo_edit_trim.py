from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0289_photo_color_label_pick"),
    ]

    operations = [
        migrations.AddField(
            model_name="photoedit",
            name="trim_start",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="photoedit",
            name="trim_end",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="photoedit",
            name="trim_exact",
            field=models.BooleanField(default=False),
        ),
    ]
