from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from api.models.photo import Photo


def still_the_loaded_picture(photo: Photo) -> bool:
    locked = type(photo).objects.select_for_update(no_key=True)
    same = locked.filter(pk=photo.pk, image_hash=photo.image_hash)
    return same.values_list("pk", flat=True).first() is not None
