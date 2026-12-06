from django.db import models

from api.models.scopes import OwnedQuerySet
from api.models.user import User


class LibraryDriveQuerySet(OwnedQuerySet["LibraryDrive"]):
    pass


class LibraryDrive(models.Model):
    owner = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="library_drives"
    )
    folder = models.CharField(max_length=512)
    volume = models.CharField(max_length=64)
    label = models.CharField(max_length=255, blank=True, default="")
    seen_at = models.DateTimeField()

    objects = LibraryDriveQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                "owner", "folder", name="unique_library_drive_per_owner"
            )
        ]

    def __str__(self) -> str:
        return f"{self.id or 0}: {self.folder}"
