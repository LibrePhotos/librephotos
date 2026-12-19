from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0277_encrypted_fields_fernet"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="show_memories_in_timeline",
            field=models.BooleanField(default=True),
        ),
    ]
