import uuid

from django.db import models

from api.models.photo import Photo


class WaitingWrite(models.Model):
    photo = models.ForeignKey(
        Photo, on_delete=models.CASCADE, related_name="waiting_writes"
    )
    field = models.CharField(max_length=32)
    edit = models.UUIDField(default=uuid.uuid4)
    failures = models.PositiveSmallIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                "photo", "field", name="unique_waiting_write_per_photo"
            )
        ]

    def __str__(self) -> str:
        return f"{self.field} of {self.photo_id}"
