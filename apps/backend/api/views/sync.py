import base64
import binascii
import hashlib
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, TypeVar
from uuid import UUID

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import connection, models
from django.db.migrations.recorder import MigrationRecorder
from django.db.models import Count, Exists, OuterRef, Q, QuerySet, Subquery
from django.db.models.functions import Now
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.drf.exceptions import Gone
from api.drf.params import parse_query
from api.drf.request_user import request_user
from api.editing.trims import placeholder_withheld
from api.models import (
    AlbumAuto,
    AlbumPlace,
    AlbumThing,
    AlbumUser,
    AlbumUserMember,
    AlbumUserPhoto,
    DeletionLog,
    File,
    Person,
    Photo,
    Tag,
    User,
)
from api.models.photo import shown_photo_q
from api.serializers.person import first_face_of_person
from api.serializers.sync import (
    AUTO_ALBUM_VALUES,
    PERSON_VALUES,
    PHOTO_VALUES,
    PLACEHOLDER_WITHHELD,
    SHARED_USER_VALUES,
    USER_ALBUM_VALUES,
    SyncQuery,
    serialize_auto_album_row,
    serialize_named_album_row,
    serialize_person_row,
    serialize_shared_photo_row,
    serialize_shared_user_row,
    serialize_user_album_row,
)
from api.serializers.sync_responses import (
    SyncAutoAlbumsResponseSerializer,
    SyncCountsSerializer,
    SyncPersonsResponseSerializer,
    SyncPhotosResponseSerializer,
    SyncPlaceAlbumsResponseSerializer,
    SyncSharingResponseSerializer,
    SyncTagAlbumsResponseSerializer,
    SyncThingAlbumsResponseSerializer,
    SyncUserAlbumsResponseSerializer,
)
from api.sharing.grants import GrantLookup

ENVELOPE_VERSION = 2

# One ``.values()`` row of a feed.
Row = dict[str, Any]

ViewT = TypeVar("ViewT", bound=APIView)


# --------------------------------------------------------------------------- #
# cursor helpers
# --------------------------------------------------------------------------- #
CURSOR_OVERLAP = timedelta(minutes=10)
CURSOR_FORMAT = "2"


@dataclass(frozen=True)
class SyncCursor:
    anchor: datetime
    continuing: bool
    after: datetime | None
    after_pk: str | None

    def encode(self) -> str:
        after = "" if self.after is None else self.after.isoformat()
        kind = "c" if self.continuing else "r"
        raw = "|".join(
            (CURSOR_FORMAT, kind, self.anchor.isoformat(), after, self.after_pk or "")
        )
        return base64.urlsafe_b64encode(raw.encode()).decode()

    @classmethod
    def decode(cls, token: str) -> SyncCursor:
        raw = base64.urlsafe_b64decode(token.encode()).decode()
        if not raw.startswith(f"{CURSOR_FORMAT}|"):
            iso, pk = raw.split("|", 1)
            last_modified = aware(iso)
            return cls(last_modified, False, last_modified, pk)
        _, kind, anchor, after, after_pk = raw.split("|")
        if kind not in ("c", "r"):
            raise ValueError(kind)
        return cls(
            aware(anchor),
            kind == "c",
            aware(after) if after else None,
            after_pk or None,
        )

    def tombstones_since(self) -> datetime | None:
        return None if self.continuing else self.anchor - CURSOR_OVERLAP

    def expired(self, now: datetime) -> bool:
        horizon = now - timedelta(days=DeletionLog.PRUNE_HORIZON_DAYS)
        too_old = self.anchor - CURSOR_OVERLAP < horizon
        return too_old or self.anchor > now + CURSOR_OVERLAP


def aware(iso: str) -> datetime:
    value = datetime.fromisoformat(iso)
    if value.tzinfo is None:
        raise ValueError(iso)
    return value.astimezone(UTC)


def invalid_cursor() -> ValidationError:
    return ValidationError(
        {"cursor": "The sync cursor is not valid."}, code="invalid_cursor"
    )


def database_now(user: User) -> datetime:
    stamp = (
        User.objects.filter(pk=user.pk)
        .annotate(now=Now())
        .values_list("now", flat=True)
        .first()
    )
    if not isinstance(stamp, datetime) or stamp.tzinfo is None:
        raise RuntimeError(f"The database clock gave {stamp!r}, not an aware time")
    return stamp


def read_cursor(token: str | None, now: datetime) -> SyncCursor | None:
    if not token:
        return None
    try:
        cursor = SyncCursor.decode(token)
        expired = cursor.expired(now)
    except (
        ValueError,
        TypeError,
        OverflowError,
        binascii.Error,
        UnicodeDecodeError,
    ) as error:
        raise invalid_cursor() from error
    if expired:
        raise Gone(
            "The sync cursor is older than the deletion log; pull again "
            "without a cursor.",
            code="cursor_expired",
        )
    return cursor


def sync_feed(
    page: type[serializers.Serializer[None]], description: str
) -> Callable[[type[ViewT]], type[ViewT]]:
    """Declare a feed's GET: the cursor parameters and its page envelope."""
    return extend_schema_view(
        get=extend_schema(
            parameters=[SyncQuery], responses=page, description=description
        )
    )


class BaseSyncView[ModelT: models.Model](APIView):
    """Template for a single keyset-paginated delta feed."""

    permission_classes = (IsAuthenticated,)

    entity: str | None = None  # DeletionLog entity string; None disables tombstones
    values_fields: tuple[str, ...] = ()
    pk_field: str = "id"

    # ---- per-entity hooks --------------------------------------------------
    def scoped_queryset(self, user: User) -> QuerySet[ModelT]:
        """Model queryset (unordered, unpaginated) of rows this user may see."""
        raise NotImplementedError

    def annotate(self, qs: QuerySet[ModelT], user: User) -> QuerySet[ModelT]:
        """Optional extra annotations before ``.values()``."""
        return qs

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        raise NotImplementedError

    # ---- shared machinery --------------------------------------------------
    def _materialize(self, qs: QuerySet[ModelT], limit: int, user: User) -> list[Row]:
        return list(self.annotate(qs, user).values(*self.values_fields)[:limit])

    def _apply_keyset(
        self, qs: QuerySet[ModelT], cursor: SyncCursor | None
    ) -> QuerySet[ModelT]:
        if cursor is None or cursor.after is None:
            return qs
        if cursor.after_pk is None:
            return qs.filter(last_modified__gte=cursor.after)
        return qs.filter(
            Q(last_modified__gt=cursor.after)
            | (
                Q(last_modified=cursor.after)
                & Q(**{f"{self.pk_field}__gt": cursor.after_pk})
            )
        )

    def get_tombstones(self, user: User, since: datetime | None) -> list[str]:
        if self.entity is None or since is None:
            return []
        return [
            str(eid)
            for eid in DeletionLog.objects.owned_by(user)
            .filter(entity=self.entity, deleted_at__gte=since)
            .values_list("entity_id", flat=True)
        ]

    def _resume(
        self, cursor: SyncCursor | None, rows: list[Row], anchor: datetime
    ) -> SyncCursor:
        after, after_pk = (cursor.after, cursor.after_pk) if cursor else (None, None)
        if rows:
            after, after_pk = rows[-1]["last_modified"], str(rows[-1][self.pk_field])
        floor = anchor - CURSOR_OVERLAP
        if after is not None and after >= floor:
            after, after_pk = floor, None
        return SyncCursor(anchor, False, after, after_pk)

    def get(self, request: Request) -> Response:
        user = request_user(request)
        params = parse_query(request, SyncQuery)
        now = database_now(user)
        cursor = read_cursor(params.get("cursor") or None, now)
        page_size = params["page_size"]

        try:
            qs = self._apply_keyset(self.scoped_queryset(user), cursor)
        except (ValueError, DjangoValidationError) as error:
            raise invalid_cursor() from error
        rows = self._materialize(
            qs.order_by("last_modified", self.pk_field), page_size, user
        )
        items = self.serialize_page(rows, user)

        anchor = cursor.anchor if cursor is not None and cursor.continuing else now
        next_cursor = None
        if len(rows) == page_size:
            last = rows[-1]
            resume = SyncCursor(
                anchor, True, last["last_modified"], str(last[self.pk_field])
            )
            next_cursor = resume.encode()
        else:
            resume = self._resume(cursor, rows, anchor)

        envelope: dict[str, object] = {
            "v": ENVELOPE_VERSION,
            "items": items,
            "tombstones": self.get_tombstones(
                user, None if cursor is None else cursor.tombstones_since()
            ),
            "next_cursor": next_cursor,
            "resume_cursor": resume.encode(),
            "server_time": now.isoformat(),
        }
        if cursor is None:
            envelope["total"] = self.scoped_queryset(user).count()
        return Response(envelope)


# --------------------------------------------------------------------------- #
# Photos
# --------------------------------------------------------------------------- #
def synced_photos(user: User) -> QuerySet[Photo]:
    """The photos ``user``'s phone mirrors.

    Their own, hidden, trashed and removed ones too (the app filters those),
    and the photos shared with them that their owner has not hidden, trashed
    or removed (GHSA-57r4-v566-3rcw, GHSA-9j7w-vxf9-x93c). A subquery, so a
    photo shared with several users is one row.
    """
    shared = Photo.objects.shown().shared_with(user).values("pk")
    return Photo.objects.filter(Photo.objects.owner_q(user) | Q(pk__in=shared))


@sync_feed(
    SyncPhotosResponseSerializer,
    "The requester's photos and the photos shared to them.",
)
class SyncPhotosView(BaseSyncView[Photo]):
    entity = DeletionLog.ENTITY_PHOTO
    values_fields = PHOTO_VALUES + ("has_motion", PLACEHOLDER_WITHHELD)

    def scoped_queryset(self, user: User) -> QuerySet[Photo]:
        return synced_photos(user)

    def get_tombstones(self, user: User, since: datetime | None) -> list[str]:
        tombstones = super().get_tombstones(user, since)
        if since is None:
            return tombstones
        withdrawn = (
            Photo.objects.shared_with(user)
            .exclude(shown_photo_q())
            .filter(last_modified__gte=since)
            .values_list("pk", flat=True)
        )
        seen = set(tombstones)
        return tombstones + [str(pk) for pk in withdrawn if str(pk) not in seen]

    def annotate(self, qs: QuerySet[Photo], user: User) -> QuerySet[Photo]:
        motion = File.objects.filter(
            pk=OuterRef("main_file"), embedded_media__isnull=False
        )
        return qs.annotate(
            has_motion=Exists(motion), **{PLACEHOLDER_WITHHELD: placeholder_withheld()}
        )

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        grants = GrantLookup(user)
        return [
            serialize_shared_photo_row(r, grants.for_owner(r["owner_id"]), user.pk)
            for r in rows
        ]


# --------------------------------------------------------------------------- #
# Persons (only USER-kind are mirrored: the People album grid)
# --------------------------------------------------------------------------- #
@sync_feed(SyncPersonsResponseSerializer, "The people the requester named.")
class SyncPersonsView(BaseSyncView[Person]):
    entity = DeletionLog.ENTITY_PERSON
    values_fields = PERSON_VALUES + ("first_face_photo_hash",)

    def scoped_queryset(self, user: User) -> QuerySet[Person]:
        return Person.objects.owned_by(user).filter(kind=Person.KIND_USER)

    def annotate(self, qs: QuerySet[Person], user: User) -> QuerySet[Person]:
        # The People list's cover fallback, for ``effective_cover_hash``.
        first_face = first_face_of_person(user)
        return qs.annotate(
            first_face_photo_hash=Subquery(first_face.values("photo__image_hash")[:1])
        )

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        return [serialize_person_row(r) for r in rows]


# --------------------------------------------------------------------------- #
# User albums (membership embedded)
# --------------------------------------------------------------------------- #
@sync_feed(
    SyncUserAlbumsResponseSerializer,
    "The requester's albums and the albums shared to them, with their photos.",
)
class SyncUserAlbumsView(BaseSyncView[AlbumUser]):
    entity = DeletionLog.ENTITY_ALBUM_USER
    values_fields = USER_ALBUM_VALUES

    def scoped_queryset(self, user: User) -> QuerySet[AlbumUser]:
        return AlbumUser.objects.owned_or_shared_to(user)

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        ids = [r["id"] for r in rows]
        own = {r["id"] for r in rows if r["owner_id"] == user.id}
        membership: defaultdict[int, list[str]] = defaultdict(list)
        # The owner's phone gets their hidden photos too and filters them; a
        # member gets only what the album shows (``vouched``).
        for links in (
            AlbumUserPhoto.objects.listed().filter(albumuser_id__in=own),
            AlbumUserPhoto.objects.vouched()
            .filter(albumuser_id__in=ids)
            .exclude(albumuser_id__in=own),
        ):
            for aid, pid in links.values_list("albumuser_id", "photo_id"):
                membership[aid].append(str(pid))
        for r in rows:
            if (
                r["id"] not in own
                and str(r["cover_photo_id"]) not in membership[r["id"]]
            ):
                r["cover_photo__image_hash"] = None
        shared_ids = set(
            AlbumUserMember.objects.filter(albumuser_id__in=ids).values_list(
                "albumuser_id", flat=True
            )
        )
        return [
            serialize_user_album_row(r, membership[r["id"]], r["id"] in shared_ids)
            for r in rows
        ]


# --------------------------------------------------------------------------- #
# Auto albums (membership embedded)
# --------------------------------------------------------------------------- #
def shown_to(
    user: User,
    album_model: type[AlbumAuto] | type[AlbumThing] | type[AlbumPlace],
    through: str,
) -> Q:
    """The rows of an album's photo table that ``user`` may get: every photo
    of their own albums, only the shown ones (``shown_photo_q``) of an album
    shared with them."""
    return album_model.objects.owner_q(user, through=through) | shown_photo_q("photo__")


@sync_feed(SyncAutoAlbumsResponseSerializer, "The event albums, with their photos.")
class SyncAutoAlbumsView(BaseSyncView[AlbumAuto]):
    entity = DeletionLog.ENTITY_ALBUM_AUTO
    values_fields = AUTO_ALBUM_VALUES

    def scoped_queryset(self, user: User) -> QuerySet[AlbumAuto]:
        return AlbumAuto.objects.owned_or_shared_to(user)

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        ids = [r["id"] for r in rows]
        membership: defaultdict[int, list[UUID]] = defaultdict(list)
        through = AlbumAuto.photos.through
        links = through.objects.filter(albumauto_id__in=ids).filter(
            shown_to(user, AlbumAuto, "albumauto__")
        )
        for aid, pid in links.values_list("albumauto_id", "photo_id"):
            membership[aid].append(pid)
        # Cover = first member's image_hash. One query for the whole page.
        first_photo = {aid: pids[0] for aid, pids in membership.items() if pids}
        hash_by_id = dict(
            Photo.objects.filter(id__in=first_photo.values()).values_list(
                "id", "image_hash"
            )
        )
        out: list[Row] = []
        for r in rows:
            pids = membership[r["id"]]
            first_pid = first_photo.get(r["id"])
            cover = hash_by_id.get(first_pid) if first_pid is not None else None
            out.append(serialize_auto_album_row(r, [str(p) for p in pids], cover))
        return out


# --------------------------------------------------------------------------- #
# Thing / Place / Tag albums (list mirrors, no membership)
# --------------------------------------------------------------------------- #
@sync_feed(SyncThingAlbumsResponseSerializer, "The thing albums, without their photos.")
class SyncThingAlbumsView(BaseSyncView[AlbumThing]):
    entity = DeletionLog.ENTITY_ALBUM_THING
    values_fields = ("id", "title", "photo_count", "last_modified")

    def scoped_queryset(self, user: User) -> QuerySet[AlbumThing]:
        return AlbumThing.objects.owned_or_shared_to(user)

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        ids = [r["id"] for r in rows]
        covers: defaultdict[int, list[str]] = defaultdict(list)
        through = AlbumThing.cover_photos.through
        links = through.objects.filter(albumthing_id__in=ids).filter(
            shown_to(user, AlbumThing, "albumthing__")
        )
        for aid, phash in links.values_list("albumthing_id", "photo__image_hash"):
            if phash:
                covers[aid].append(phash)
        return [serialize_named_album_row(r, covers[r["id"]]) for r in rows]


@sync_feed(SyncPlaceAlbumsResponseSerializer, "The place albums, without their photos.")
class SyncPlaceAlbumsView(BaseSyncView[AlbumPlace]):
    entity = DeletionLog.ENTITY_ALBUM_PLACE
    values_fields = ("id", "title", "geolocation_level", "last_modified")

    def scoped_queryset(self, user: User) -> QuerySet[AlbumPlace]:
        return AlbumPlace.objects.owned_or_shared_to(user)

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        # AlbumPlace has no stored photo_count column; count membership for the
        # page in one grouped query.
        ids = [r["id"] for r in rows]
        grouped = (
            AlbumPlace.photos.through.objects.filter(albumplace_id__in=ids)
            .filter(shown_to(user, AlbumPlace, "albumplace__"))
            .values("albumplace_id")
            .annotate(n=Count("photo_id"))
        )
        counts = {row["albumplace_id"]: row["n"] for row in grouped}
        out: list[Row] = []
        for r in rows:
            r = {**r, "photo_count": counts.get(r["id"], 0)}
            out.append(
                serialize_named_album_row(
                    r, [], extra={"geolocation_level": r["geolocation_level"]}
                )
            )
        return out


@sync_feed(
    SyncTagAlbumsResponseSerializer, "The requester's tags, without their photos."
)
class SyncTagAlbumsView(BaseSyncView[Tag]):
    entity = DeletionLog.ENTITY_TAG
    values_fields = ("id", "name", "photo_count", "last_modified")

    def scoped_queryset(self, user: User) -> QuerySet[Tag]:
        return Tag.objects.owned_by(user)

    def _materialize(self, qs: QuerySet[Tag], limit: int, user: User) -> list[Row]:
        # The feed calls Tag.name the title, as the other album feeds do.
        rows = super()._materialize(qs, limit, user)
        for r in rows:
            r["title"] = r.pop("name")
        return rows

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        return [serialize_named_album_row(r, []) for r in rows]


# --------------------------------------------------------------------------- #
# Sharing surface (shared_user profiles)
# --------------------------------------------------------------------------- #
@sync_feed(
    SyncSharingResponseSerializer,
    "The users the requester shares with, and those who share with the requester.",
)
class SyncSharingView(BaseSyncView[User]):
    entity = None  # user profiles are not tombstoned via DeletionLog
    values_fields = SHARED_USER_VALUES

    def _relevant_user_ids(self, user: User) -> set[int]:
        ids: set[int] = set()
        # People I share my photos/albums with.
        ids.update(
            Photo.shared_to.through.objects.filter(
                Photo.objects.owner_q(user, through="photo__")
            ).values_list("user_id", flat=True)
        )
        for through, owner_lookup in (
            (AlbumUserMember, "albumuser__owner"),
            (AlbumAuto.shared_to.through, "albumauto__owner"),
            (AlbumThing.shared_to.through, "albumthing__owner"),
            (AlbumPlace.shared_to.through, "albumplace__owner"),
        ):
            ids.update(
                through.objects.filter(**{owner_lookup: user}).values_list(
                    "user_id", flat=True
                )
            )
        # People who share their photos/albums with me.
        ids.update(
            Photo.objects.filter(shared_to=user).values_list("owner_id", flat=True)
        )
        for model in (AlbumUser, AlbumAuto, AlbumThing, AlbumPlace):
            ids.update(
                model.objects.filter(shared_to=user).values_list("owner_id", flat=True)
            )
        ids.discard(user.id)
        return ids

    def scoped_queryset(self, user: User) -> QuerySet[User]:
        return User.objects.filter(id__in=self._relevant_user_ids(user))

    def serialize_page(self, rows: list[Row], user: User) -> list[Row]:
        return [serialize_shared_user_row(r) for r in rows]


# --------------------------------------------------------------------------- #
# Counts (client integrity check, doc 04 §5)
# --------------------------------------------------------------------------- #
def database_instance() -> str:
    first = (
        MigrationRecorder(connection)
        .migration_qs.order_by("id")
        .values_list("id", "applied")
        .first()
    )
    if first is None:
        return ""
    pk, applied = first
    if timezone.is_naive(applied):
        applied = applied.replace(tzinfo=UTC)
    stamp = applied.astimezone(UTC).isoformat()
    return hashlib.sha256(f"{pk}:{stamp}".encode()).hexdigest()[:16]


class SyncCountsView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(responses=SyncCountsSerializer)
    def get(self, request: Request) -> Response:
        user = request_user(request)
        return Response(
            {
                "photos": synced_photos(user).count(),
                "persons": Person.objects.owned_by(user)
                .filter(kind=Person.KIND_USER)
                .count(),
                "user_albums": AlbumUser.objects.owned_or_shared_to(user).count(),
                "auto_albums": AlbumAuto.objects.owned_or_shared_to(user).count(),
                "thing_albums": AlbumThing.objects.owned_or_shared_to(user).count(),
                "place_albums": AlbumPlace.objects.owned_or_shared_to(user).count(),
                "tags": Tag.objects.owned_by(user).count(),
                "server_time": timezone.now().isoformat(),
                "database_id": database_instance(),
            }
        )
