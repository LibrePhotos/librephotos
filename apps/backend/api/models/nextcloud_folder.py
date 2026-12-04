from django.db import models

from api.models.user import User


class NextcloudFolder(models.Model):
    user = models.OneToOneField(
        User, null=True, on_delete=models.SET_NULL, related_name="nextcloud_folder"
    )
    name = models.CharField(max_length=255, unique=True)

    def __str__(self) -> str:
        return self.name
