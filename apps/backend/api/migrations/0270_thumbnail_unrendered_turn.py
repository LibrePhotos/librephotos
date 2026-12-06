from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0269_derived_file_removal"),
    ]

    operations = [
        migrations.AddField(
            model_name="thumbnail",
            name="unrendered_turn",
            field=models.JSONField(blank=True, null=True),
        ),
    ]
