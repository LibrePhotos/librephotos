import logging
from collections.abc import Iterable

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError

from api.albums.members import MEMBER_SWITCHES, take_out_contributions
from api.models import AlbumRole, AlbumUserMember, AlbumUserPhoto
from api.models.album_user import AlbumUser
from api.models.deletion_log import DeletionLog
from api.models.user import User
from api.sync_signals import clear_tombstones

logger = logging.getLogger(__name__)


def _lock_owned_albums(user: User, album_ids: Iterable[int]) -> dict[int, AlbumUser]:
    ids = set(album_ids)
    owned = AlbumUser.objects.owned_by(user).filter(pk__in=ids)
    list(
        AlbumUserMember.objects.select_for_update()
        .filter(albumuser__in=owned.values("pk"))
        .order_by("albumuser_id", "pk")
        .values_list("pk", flat=True)
    )
    albums = {album.pk: album for album in owned.select_for_update().order_by("pk")}
    if len(albums) != len(ids):
        raise NotFound()
    return albums


def _member_copy(target: AlbumUser, member: AlbumUserMember) -> AlbumUserMember:
    values = {name: getattr(member, name) for name in MEMBER_SWITCHES}
    return AlbumUserMember(
        albumuser=target, user_id=member.user_id, role=member.role, **values
    )


def _incoming_members(sources: list[AlbumUser]) -> dict[int, AlbumUserMember]:
    incoming: dict[int, AlbumUserMember] = {}
    for member in AlbumUserMember.objects.filter(albumuser__in=sources).order_by("pk"):
        current = incoming.get(member.user_id)
        if current is None or (
            member.role == AlbumRole.CONTRIBUTOR
            and current.role != AlbumRole.CONTRIBUTOR
        ):
            incoming[member.user_id] = member
    return incoming


def _merge_members(target: AlbumUser, incoming: dict[int, AlbumUserMember]) -> int:
    existing = {
        member.user_id: member
        for member in AlbumUserMember.objects.filter(albumuser=target).select_related(
            "user"
        )
    }
    new_members: list[AlbumUserMember] = []
    upgraded = 0
    for user_id, member in incoming.items():
        current = existing.get(user_id)
        if current is None:
            new_members.append(_member_copy(target, member))
        elif member.role == AlbumRole.CONTRIBUTOR and current.role != member.role:
            take_out_contributions(target, current.user)
            current.role = member.role
            current.save(update_fields=["role"])
            upgraded += 1
    if new_members:
        AlbumUserMember.objects.bulk_create(new_members, batch_size=1000)
        clear_tombstones(
            DeletionLog.ENTITY_ALBUM_USER,
            [target.pk],
            [member.user_id for member in new_members],
        )
    return len(new_members) + upgraded


def _merge_photos(owner: User, target: AlbumUser, sources: list[AlbumUser]) -> int:
    contributors = set(
        AlbumUserMember.objects.filter(
            albumuser__in=sources, role=AlbumRole.CONTRIBUTOR
        ).values_list("albumuser_id", "user_id")
    )
    present = set(
        AlbumUserPhoto.objects.filter(albumuser=target).values_list(
            "photo_id", flat=True
        )
    )
    links: list[AlbumUserPhoto] = []
    rows = (
        AlbumUserPhoto.objects.filter(albumuser__in=sources)
        .order_by("pk")
        .values_list("albumuser_id", "photo_id", "added_by_id", "photo__owner_id")
    )
    for album_id, photo_id, added_by_id, photo_owner_id in rows:
        own = photo_owner_id == owner.pk
        contributed = added_by_id == photo_owner_id and (
            (album_id, added_by_id) in contributors
        )
        if photo_id in present or not (own or contributed):
            continue
        present.add(photo_id)
        links.append(
            AlbumUserPhoto(albumuser=target, photo_id=photo_id, added_by_id=added_by_id)
        )
    if links:
        AlbumUserPhoto.objects.bulk_create(links, batch_size=1000)
    return len(links)


@transaction.atomic
def merge_user_albums(
    user: User, target_album_id: int, source_album_ids: list[int]
) -> dict[str, int]:
    albums = _lock_owned_albums(user, [target_album_id, *source_album_ids])
    target = albums[target_album_id]
    if target.locked:
        raise ValidationError(
            {
                "target_album_id": "This album is locked. Unlock it to merge albums into it."
            },
            code="album_locked",
        )
    sources = [albums[pk] for pk in sorted(set(source_album_ids))]
    incoming = _incoming_members(sources)
    members_moved = _merge_members(target, incoming)
    photos_moved = _merge_photos(user, target, sources)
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
        "photos_moved": photos_moved,
        "members_moved": members_moved,
    }


@transaction.atomic
def delete_user_albums(user: User, album_ids: list[int]) -> int:
    albums = _lock_owned_albums(user, album_ids)
    for album in albums.values():
        album.delete()
    logger.info("Deleted %s user albums for user %s", len(albums), user.pk)
    return len(albums)
