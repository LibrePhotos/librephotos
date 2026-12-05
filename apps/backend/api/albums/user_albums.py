"""Filing photos into a user's own album (#612).

An upload can name the album it goes into. The album is resolved through the
owner scope when the upload completes (``upload_target_album``), and the photo
is added once it has been imported (``add_photo_to_user_album``, the last link
of the import chain that matters for the album, or directly for a file the
library already holds). Only the album's owner may file into it; contributors
come with #464.
"""

import logging

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from api.albums.members import MEMBER_SWITCHES
from api.models import AlbumRole, AlbumUserMember, AlbumUserPhoto, Photo
from api.models.album_user import AlbumUser
from api.models.deletion_log import DeletionLog
from api.models.user import User
from api.sync_signals import clear_tombstones

logger = logging.getLogger(__name__)


class AlbumRefusedError(Exception):
    """The album an upload names cannot take photos: ``code`` says why."""

    code = "album_refused"
    message = "This album cannot take photos."


class AlbumNotFoundError(AlbumRefusedError):
    """Not one of the uploader's albums (deleted, or someone else's)."""

    code = "album_not_found"
    message = "Album not found."


class AlbumLockedError(AlbumRefusedError):
    """A locked album's photo set is read-only (#867)."""

    code = "album_locked"
    message = "This album is locked. Unlock it to add photos."


def upload_target_album(user: User, album_id: int) -> AlbumUser:
    """The album of ``user`` an upload files into, or why it cannot.

    Raises ``AlbumNotFoundError`` for an id that is not one of the user's own
    albums (another user's album answers the same as a missing one) and
    ``AlbumLockedError`` for a locked album.
    """
    album = AlbumUser.objects.owned_by(user).filter(id=album_id).first()
    if album is None:
        raise AlbumNotFoundError()
    if album.locked:
        raise AlbumLockedError()
    return album


def add_photo_to_user_album(photo: Photo, album_id: int) -> bool:
    """Add ``photo`` to its owner's album ``album_id``; False when it cannot.

    Runs in the upload's import chain, so the album is resolved again: it may
    have been deleted or locked since the upload completed, and the photo may
    be gone. Neither is an error; the photo simply stays in the library.
    """
    if not Photo.objects.filter(pk=photo.pk).exists():
        logger.info("Upload %s is gone; not added to album %s", photo.pk, album_id)
        return False
    try:
        album = upload_target_album(photo.owner, album_id)
    except AlbumRefusedError as refused:
        logger.info(
            "Upload %s not added to album %s: %s", photo.pk, album_id, refused.code
        )
        return False
    album.photos.add(photo)
    logger.info("Upload %s added to user album %s", photo.pk, album.id)
    return True


def _owned_albums_locked(user: User, album_ids: list[int]) -> list[AlbumUser]:
    albums = list(
        AlbumUser.objects.owned_by(user)
        .select_for_update()
        .filter(pk__in=album_ids)
        .order_by("pk")
    )
    if len(albums) != len(set(album_ids)):
        raise NotFound()
    return albums


def _member_copy(target: AlbumUser, member: AlbumUserMember) -> AlbumUserMember:
    values = {name: getattr(member, name) for name in MEMBER_SWITCHES}
    return AlbumUserMember(
        albumuser=target, user_id=member.user_id, role=member.role, **values
    )


@transaction.atomic
def merge_user_albums(
    user: User, target_album_id: int, source_album_ids: list[int]
) -> dict[str, int]:
    target = next(
        iter(_owned_albums_locked(user, [target_album_id])),
        None,
    )
    if target is None:
        raise NotFound()
    if target.locked:
        raise ValidationError(
            {
                "target_album_id": "This album is locked. Unlock it to merge albums into it."
            },
            code="album_locked",
        )
    sources = _owned_albums_locked(user, source_album_ids)

    target_photo_ids = set(
        AlbumUserPhoto.objects.filter(albumuser=target).values_list(
            "photo_id", flat=True
        )
    )
    links: list[AlbumUserPhoto] = []
    for link in AlbumUserPhoto.objects.filter(albumuser__in=sources).order_by("pk"):
        if link.photo_id in target_photo_ids:
            continue
        target_photo_ids.add(link.photo_id)
        links.append(
            AlbumUserPhoto(
                albumuser=target, photo_id=link.photo_id, added_by_id=link.added_by_id
            )
        )
    if links:
        AlbumUserPhoto.objects.bulk_create(links, batch_size=1000)

    incoming: dict[int, AlbumUserMember] = {}
    for member in AlbumUserMember.objects.filter(albumuser__in=sources).order_by("pk"):
        current = incoming.get(member.user_id)
        if current is None or (
            member.role == AlbumRole.CONTRIBUTOR
            and current.role != AlbumRole.CONTRIBUTOR
        ):
            incoming[member.user_id] = member

    existing = {
        member.user_id: member
        for member in AlbumUserMember.objects.select_for_update().filter(
            albumuser=target
        )
    }
    new_members: list[AlbumUserMember] = []
    members_moved = 0
    new_member_ids: list[int] = []
    for user_id, member in incoming.items():
        current = existing.get(user_id)
        if current is None:
            new_members.append(_member_copy(target, member))
            new_member_ids.append(user_id)
            members_moved += 1
        elif member.role == AlbumRole.CONTRIBUTOR and current.role != member.role:
            current.role = member.role
            current.save(update_fields=["role"])
            members_moved += 1
    if new_members:
        AlbumUserMember.objects.bulk_create(new_members, batch_size=1000)
        clear_tombstones(DeletionLog.ENTITY_ALBUM_USER, [target.pk], new_member_ids)

    for source in sources:
        source.delete()
    AlbumUser.objects.filter(pk=target.pk).update(last_modified=timezone.now())
    logger.info(
        "Merged %s user albums into album %s for user %s",
        len(sources),
        target.pk,
        user.pk,
    )
    return {
        "merged": len(sources),
        "photos_moved": len(links),
        "members_moved": members_moved,
    }


@transaction.atomic
def delete_user_albums(user: User, album_ids: list[int]) -> int:
    albums = _owned_albums_locked(user, album_ids)
    for album in albums:
        album.delete()
    logger.info("Deleted %s user albums for user %s", len(albums), user.pk)
    return len(albums)
