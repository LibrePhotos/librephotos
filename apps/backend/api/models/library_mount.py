from django.db import models

from api.models.scopes import OwnedQuerySet
from api.models.user import User


class LibraryMountQuerySet(OwnedQuerySet["LibraryMount"]):
    pass


class LibraryMount(models.Model):
    owner = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="library_mounts"
    )
    path = models.CharField(max_length=512)
    device = models.CharField(max_length=64)
    fstype = models.CharField(max_length=64, blank=True, default="")
    source = models.CharField(max_length=512, blank=True, default="")
    seen_at = models.DateTimeField()

    objects = LibraryMountQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                "owner", "path", name="unique_library_mount_per_owner"
            )
        ]

    def __str__(self) -> str:
        return f"{self.id or 0}: {self.path}"
