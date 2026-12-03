from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0268_ocr_text_of_the_small_model"),
    ]

    operations = [
        migrations.CreateModel(
            name="DerivedFileRemoval",
            fields=[
                ("id", models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("image_hash", models.CharField(blank=True, default="", max_length=64)),
                ("path", models.TextField(blank=True, default="")),
                ("size", models.BigIntegerField(null=True)),
                ("mtime_ns", models.BigIntegerField(null=True)),
                ("replay_at", models.DateTimeField(db_index=True)),
            ],
            options={
                "verbose_name": "Derived File Removal",
                "verbose_name_plural": "Derived File Removals",
            },
        ),
        migrations.AddField(
            model_name="thumbnail",
            name="rendered_from",
            field=models.CharField(blank=True, db_default="", default="", max_length=64),
        ),
    ]
