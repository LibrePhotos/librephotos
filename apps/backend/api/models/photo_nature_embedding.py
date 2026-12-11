from django.db import models

from api.models.photo import Photo

NATURE_MODEL = "bioclip2_int8"


class PhotoNatureEmbedding(models.Model):
    photo = models.OneToOneField(
        Photo, on_delete=models.CASCADE, primary_key=True, related_name="nature"
    )
    model = models.CharField(max_length=32, default=NATURE_MODEL)
    embedding = models.BinaryField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"nature {self.photo_id}"
