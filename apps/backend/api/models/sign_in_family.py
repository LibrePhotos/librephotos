from django.db import models

from api.models.user import User


class SignInFamily(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    sign_in_id = models.CharField(max_length=64)
    current_jti = models.CharField(max_length=255)
    previous_jti = models.CharField(max_length=255, blank=True, default="")
    rotated_at = models.DateTimeField(null=True, blank=True)
    successor = models.JSONField(null=True, blank=True)
    expires_at = models.DateTimeField(db_index=True)
    ended = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "sign_in_id"], name="unique_sign_in_family"
            )
        ]

    def __str__(self) -> str:
        return f"sign-in {self.sign_in_id} of user {self.user_id}"
