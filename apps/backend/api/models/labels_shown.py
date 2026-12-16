from django.contrib.auth.models import AnonymousUser
from django.db.models import Q

from api.models.photo import Photo
from api.models.photo_labels import UNSET
from api.models.user import User

LABEL_KEYS = ("color_label", "pick")


def labelled_q(through: str = "") -> Q:
    return ~Q(**{f"{through}color_label": UNSET}) | ~Q(**{f"{through}pick": UNSET})


def labels_shown_for(mode: str, has_labelled_photos: bool) -> bool:
    if mode == User.PhotoLabels.AUTO:
        return has_labelled_photos
    return mode == User.PhotoLabels.ON


def shows_photo_labels(user: User | AnonymousUser) -> bool:
    mode = getattr(user, "photo_labels", User.PhotoLabels.AUTO)
    if mode != User.PhotoLabels.AUTO:
        return labels_shown_for(mode, False)
    return Photo.objects.owned_by(user).filter(labelled_q()).exists()
