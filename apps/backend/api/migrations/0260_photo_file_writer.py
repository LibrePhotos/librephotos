from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0259_photo_rating_edits"),
    ]

    operations = [
        migrations.RenameField(
            model_name="photo",
            old_name="rating_writer",
            new_name="file_writer",
        ),
        migrations.RenameField(
            model_name="photo",
            old_name="rating_writer_until",
            new_name="file_writer_until",
        ),
        migrations.AddField(
            model_name="photo",
            name="unwritten_keywords",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="photo",
            name="keyword_edits",
            field=models.PositiveIntegerField(db_default=0, default=0),
        ),
        migrations.AddField(
            model_name="photo",
            name="keyword_write_failures",
            field=models.PositiveSmallIntegerField(db_default=0, default=0),
        ),
    ]
