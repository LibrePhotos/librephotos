from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0287_different_people"),
    ]

    operations = [
        migrations.AddField(
            model_name="person",
            name="hidden",
            field=models.BooleanField(default=False),
        ),
    ]
