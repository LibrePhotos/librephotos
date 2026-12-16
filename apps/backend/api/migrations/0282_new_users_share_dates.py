from django.db import migrations, models

import api.models.user


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0281_sign_in_family"),
    ]

    operations = [
        migrations.AlterField(
            model_name="user",
            name="public_sharing_defaults",
            field=models.JSONField(
                default=api.models.user.get_new_user_public_sharing_settings
            ),
        ),
    ]
