from __future__ import annotations

from datetime import timedelta

from django.db import models
from django.db.models.functions import Now

STAGING_LEASE = timedelta(minutes=10)


class StagedDeletionQuerySet(models.QuerySet["StagedDeletion"]):
    def lease_expired(self) -> StagedDeletionQuerySet:
        return self.filter(staged_at__lt=Now() - STAGING_LEASE)


class StagedDeletion(models.Model):
    token = models.UUIDField(db_index=True)
    photo_id = models.UUIDField()
    file_hash = models.CharField(max_length=64)
    path = models.TextField()
    staged_path = models.TextField()
    staged_at = models.DateTimeField(db_default=Now(), db_index=True)

    objects = StagedDeletionQuerySet.as_manager()

    class Meta:
        verbose_name = "Staged Deletion"
        verbose_name_plural = "Staged Deletions"

    def __str__(self) -> str:
        return f"Staged deletion of file {self.file_hash}"
