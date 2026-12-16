from rest_framework.request import Request

from api.accounts.own_computer import program_here
from api.models import AlbumUser, AlbumUserShare, Photo, PhotoShare, User


def _nobody_else_connects(request: Request) -> bool:
    own = program_here(request)
    return own is not None and own.is_closed_to_others


def _is_only_account(user: User) -> bool:
    others = User.objects.exclude(pk=user.pk)
    return not others.exclude(username="deleted", is_active=False).exists()


def _has_public_items(user: User) -> bool:
    return (
        user.public_sharing
        or user.in_public_gallery
        or PhotoShare.objects.filter(
            Photo.objects.owner_q(user, through="photo__"), enabled=True
        ).exists()
        or AlbumUserShare.objects.filter(
            AlbumUser.objects.owner_q(user, through="album__"), enabled=True
        ).exists()
        or Photo.objects.owned_by(user).filter(public=True).exists()
    )


def shows_sharing(request: Request | None, user: User) -> bool:
    if request is None or request.user.pk != user.pk:
        return True
    if not _nobody_else_connects(request):
        return True
    return not _is_only_account(user) or _has_public_items(user)
