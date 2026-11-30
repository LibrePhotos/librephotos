from __future__ import annotations

from django.db import models

from api.models.photo import Photo


class PendingMove(models.Model):
    photo = models.OneToOneField(
        Photo, on_delete=models.CASCADE, related_name="pending_move"
    )
    indexed = models.JSONField(default=list)
    holder = models.UUIDField()
    holder_host = models.CharField(max_length=255, blank=True, default="")
    held_until = models.DateTimeField()

    class Meta:
        verbose_name = "Pending Move"
        verbose_name_plural = "Pending Moves"

    def __str__(self) -> str:
        return f"Pending move of {self.photo_id}"


class PendingMoveFile(models.Model):
    move = models.ForeignKey(
        PendingMove, on_delete=models.CASCADE, related_name="files"
    )
    source = models.TextField()
    dest = models.TextField(unique=True)
    staging = models.TextField()
    placeholder = models.JSONField(blank=True, null=True)

    class Meta:
        verbose_name = "Pending Move File"
        verbose_name_plural = "Pending Move Files"

    def __str__(self) -> str:
        return f"File of pending move {self.move_id}"
