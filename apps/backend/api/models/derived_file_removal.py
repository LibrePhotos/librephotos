from __future__ import annotations

from django.db import models


class DerivedFileRemoval(models.Model):
    image_hash = models.CharField(max_length=64, blank=True, default="")
    path = models.TextField(blank=True, default="")
    size = models.BigIntegerField(null=True)
    mtime_ns = models.BigIntegerField(null=True)
    replay_at = models.DateTimeField(db_index=True)

    class Meta:
        verbose_name = "Derived File Removal"
        verbose_name_plural = "Derived File Removals"

    def __str__(self) -> str:
        return f"Removal of the files of {self.image_hash or self.pk}"
