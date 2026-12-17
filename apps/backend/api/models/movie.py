from __future__ import annotations

import uuid

from django.db import models

from api.models.photo import Photo
from api.models.scopes import OwnedQuerySet
from api.models.user import User


def empty_document() -> dict[str, object]:
    return {"version": 1, "aspect": "16:9", "clips": [], "titles": [], "music": None}


class MovieQuerySet(OwnedQuerySet["Movie"]):
    pass


class Movie(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name="movies")
    title = models.CharField(max_length=200)
    document = models.JSONField(default=empty_document)
    version = models.PositiveIntegerField(default=1)
    music_name = models.CharField(max_length=255, blank=True, default="")
    music_file = models.CharField(max_length=64, blank=True, default="")
    music_duration = models.FloatField(null=True, blank=True)
    export_job_id = models.CharField(max_length=36, blank=True, default="")
    export_version = models.PositiveIntegerField(null=True, blank=True)
    export_photo = models.ForeignKey(
        Photo, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    export_path = models.TextField(blank=True, default="")
    export_error = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = MovieQuerySet.as_manager()

    class Meta:
        db_table = "api_movie"
        ordering = ["-updated_at"]
        indexes = [
            models.Index(
                fields=["owner", "-updated_at"], name="movie_owner_updated_idx"
            )
        ]

    def __str__(self) -> str:
        return f"Movie {self.title} ({self.pk})"
