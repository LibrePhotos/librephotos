from django.db import models

from api.models.scopes import OwnedQuerySet
from api.models.user import User


class LibraryLookQuerySet(OwnedQuerySet["LibraryLook"]):
    pass


class LibraryLook(models.Model):
    owner = models.OneToOneField(
        User, on_delete=models.CASCADE, primary_key=True, related_name="library_look"
    )
    looked_at = models.DateTimeField(null=True, blank=True)
    has_links = models.BooleanField(default=False)
    places = models.JSONField(default=dict, blank=True)
    back_at = models.DateTimeField(null=True, blank=True)
    given_up = models.JSONField(default=list, blank=True)
    trying = models.JSONField(default=list, blank=True)
    trying_job = models.CharField(max_length=36, blank=True, default="")
    retried_at = models.DateTimeField(null=True, blank=True)

    objects = LibraryLookQuerySet.as_manager()

    def __str__(self) -> str:
        return f"{self.owner_id}: {self.looked_at}"
