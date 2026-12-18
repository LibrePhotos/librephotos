from __future__ import annotations

import uuid

from django.db import models

from api.models.scopes import OwnedQuerySet
from api.models.user import User


def empty_document() -> dict[str, object]:
    return {
        "version": 1,
        "size": "a4-landscape",
        "margin": 12,
        "gap": 4,
        "pages": [{"id": "p1", "background": "#ffffff", "items": []}],
    }


class PhotoBookQuerySet(OwnedQuerySet["PhotoBook"]):
    pass


class PhotoBook(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="photo_books"
    )
    title = models.CharField(max_length=200)
    document = models.JSONField(default=empty_document)
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = PhotoBookQuerySet.as_manager()

    class Meta:
        db_table = "api_photobook"
        ordering = ["-updated_at"]
        indexes = [
            models.Index(
                fields=["owner", "-updated_at"], name="photobook_owner_updated_idx"
            )
        ]

    def __str__(self) -> str:
        return f"Photo book {self.title} ({self.pk})"
