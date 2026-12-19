from __future__ import annotations

import uuid
from collections.abc import Collection, Iterable
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from django.contrib.auth.models import AnonymousUser
from django.db import connection, models, transaction
from django.db.models import F, Q, QuerySet
from django.db.models.functions import Coalesce, Now
from django.db.models.sql import Query
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from api.models.duplicate import Duplicate
from api.models.file import File
from api.models.library_share import LibraryShare, received_library_shares
from api.models.photo_labels import ColorLabel, Pick
from api.models.photo_stack import PhotoStack
from api.models.place_names import town_name
from api.models.scopes import SharedOwnedQuerySet
from api.models.synced import SyncedModel
from api.models.user import User, get_deleted_user

if TYPE_CHECKING:
    from typing import Self

    from django.db.models.fetch_modes import FetchMode


class PhotoQuerySet(SharedOwnedQuerySet["Photo"]):
    """The per-user scopes every view and serializer goes through.

    ``owned_by`` (from ``OwnedQuerySet``) is the write scope and ``visible_to``
    the read scope. Never spell ``owner=request.user`` at a call site.
    """

    def visible_to(self, user: User | AnonymousUser | None) -> Self:
        """Photos ``user`` may read: their own, shared directly to them, public,
        or in a library shared with them (``in_shared_libraries``).

        Only their own once hidden, trashed or removed: nothing clears
        ``shared_to`` or ``public`` then, so a share or a public flag alone
        kept the photo readable by everyone it had reached
        (GHSA-57r4-v566-3rcw). Album shares are resolved by the media views,
        not here. What a library recipient sees of each photo is
        ``api.sharing.grants``' call.
        """
        q = Q(public=True)
        if isinstance(user, User) and user.is_authenticated:
            q |= Q(shared_to=user) | shared_library_q(user)
            return self.filter((q & shown_photo_q()) | self.owner_q(user))
        return self.filter(q & shown_photo_q())

    def shown(self) -> Self:
        """The photos that are not hidden, trashed or removed: the only ones
        anyone but their owner may still be shown (``shown_photo_q``)."""
        return self.filter(shown_photo_q())

    def missing(self) -> Self:
        files = Photo.files.through.objects.filter(photo_id=models.OuterRef("pk"))
        own_files = files.exclude(file__type=File.METADATA_FILE)
        main_file_gone = File.objects.filter(
            pk=models.OuterRef("main_file_id"), missing=True
        )
        return self.filter(
            Q(main_file=None)
            | ~models.Exists(files)
            | (models.Exists(main_file_gone) & ~models.Exists(own_files))
        )

    def in_shared_libraries(self, user: User | AnonymousUser | None) -> Self:
        """The photos of the libraries other users share with ``user`` (#2731).

        Never a hidden, trashed or removed photo, whoever asks: the share is
        the owner's library as their own timeline lists it.
        """
        if not (isinstance(user, User) and user.is_authenticated):
            return self.none()
        return self.filter(shared_library_q(user))

    def holding_content(self, file_hash: str) -> Self:
        """Photos indexed from ``file_hash`` or holding a file with that hash.

        ``image_hash`` names the content a photo was indexed from and stays
        when a metadata write or a re-encode only re-keys its File (#2051), so
        the file's current hash has to be asked as well.
        """
        return self.filter(
            pk__in=self.filter(
                Q(image_hash=file_hash) | Q(files__hash=file_hash)
            ).values("pk")
        )

    def shared_with_me(
        self, user: User | AnonymousUser | None, album_switch: str | None = None
    ) -> Self:
        """Photos someone else shared with ``user``, directly or in an album.

        Directly through ``shared_to``, or as the album owner's own photo in
        a user album shared to ``user`` (an album vouches for its owner's
        photos, GHSA-phvg-g65q-rhq3). A contributor's photo in a
        collaborative album (#464) stays out: it is shown in that album only,
        with the album's redaction, never in these lists. Not public photos,
        and never ``user``'s own. The "Shared with you" places, things and
        people (#2721, #2722) are built from it; call it on ``Photo.visible``
        to leave out hidden, trashed and removed photos. Subqueries rather
        than joins, so a photo shared both ways is one row without
        ``distinct()``.

        ``album_switch`` names what a list shows of the photos (``location``
        for places, ``faces`` for people, ``captions`` for things): an album
        whose owner keeps that from its members (``members_share_<switch>``)
        then adds none of its photos (#464).
        """
        if not (isinstance(user, User) and user.is_authenticated):
            return self.none()
        through_share = self.model.shared_to.through.objects.filter(user=user)
        album_q = Q(
            album_user_links__albumuser__shared_to=user,
            album_user_links__albumuser__owner=F("owner"),
        )
        if album_switch is not None:
            album_q &= Q(
                **{f"album_user_links__albumuser__members_share_{album_switch}": True}
            )
        in_shared_album = self.model.objects.filter(album_q)
        return self.filter(
            Q(pk__in=through_share.values("photo_id"))
            | Q(pk__in=in_shared_album.values("pk"))
        ).exclude(self.owner_q(user))


def shared_library_q(
    user: User,
    shares: QuerySet[LibraryShare] | list[int] | None = None,
    prefix: str = "",
) -> Q:
    """The photos of the libraries shared with ``user``, as a ``Q``.

    ``shares`` narrows the shares (one owner's, or the ones in the timeline);
    by default every share ``user`` received. ``prefix`` reaches the photos
    through a relation (``"photos__"`` from a day album). A subquery, so it
    adds no join of its own.
    """
    if shares is None:
        shares = [share.owner_id for share in received_library_shares(user)]
    owners = shares if isinstance(shares, list) else shares.values("owner_id")
    # owner-scope: library sharers
    return Q(**{f"{prefix}owner__in": owners}) & shown_photo_q(prefix)


def shown_photo_q(prefix: str = "") -> Q:
    """Not hidden, trashed or removed, as a ``Q``: what a share, a public
    flag or an album may still show to anyone but the photo's owner.

    ``visible_photo_q`` without its thumbnail condition, so a shared photo
    that is still being processed stays the recipient's as it is the owner's.
    ``prefix`` reaches the photos through a relation (``"photo__"``).
    """
    return Q(
        **{
            f"{prefix}hidden": False,
            f"{prefix}in_trashcan": False,
            f"{prefix}removed": False,
        }
    )


def highest_resolution_first(photos: QuerySet[Photo]) -> QuerySet[Photo]:
    """``photos`` with the largest ``width * height`` first, unknown sizes last.

    The NULLS LAST is explicit because Postgres puts NULL first in a
    descending sort and SQLite last, so a photo without dimensions won on
    Postgres only (#2251). Equal resolutions go to the larger file, then to
    the lowest id, so the pick is stable.
    """
    return photos.order_by(
        (F("metadata__width") * F("metadata__height")).desc(nulls_last=True),
        F("size").desc(),
        "pk",
    )


def trash_photos(photos: QuerySet[Photo]) -> int:
    """Move ``photos`` to the trash and stamp when (``trashed_at``).

    Every writer of ``in_trashcan`` goes through this or ``restore_photos``,
    so the trash retention (``api.photos.retention.empty_expired_trash``)
    always knows how long a photo has been there. A photo already in the
    trash keeps its date: trashing it again does not restart its retention.
    ``last_modified`` is bumped by hand (a queryset update skips
    ``auto_now``) so the delta-sync feed carries the change. Returns the
    number of rows updated.
    """
    with transaction.atomic():
        rows = Photo.objects.select_for_update(no_key=True).filter(
            pk__in=photos.values("pk")
        )
        list(rows.order_by("pk").values_list("pk", flat=True))
        return photos.update(
            in_trashcan=True,
            trashed_at=Coalesce(F("trashed_at"), Now()),
            last_modified=timezone.now(),
        )


def database_now() -> datetime:
    now_sql, params = Query(None).get_compiler(connection=connection).compile(Now())
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT {now_sql}", tuple(params))
        row = cursor.fetchone()
    value: object = row[0] if row else None
    parsed = parse_datetime(value) if isinstance(value, str) else value
    if not isinstance(parsed, datetime):
        raise RuntimeError(f"The database answered {value!r} for its clock")
    return parsed if timezone.is_aware(parsed) else parsed.replace(tzinfo=UTC)


def restore_photos(photos: QuerySet[Photo]) -> int:
    """Take ``photos`` out of the trash and clear ``trashed_at``.

    The counterpart of ``trash_photos``; returns the number of rows updated.
    A removed photo stays where it is: its files are gone, and out of the
    trash it would be shown nowhere and never purged.
    """
    from api.models.stack_locks import lock_stacks

    restoring = photos.filter(removed=False)
    hidden_primary = (
        Q(primary_photo=None)
        | Q(primary_photo__in_trashcan=True)
        | Q(primary_photo__removed=True)
    )
    with transaction.atomic():
        stacks = lock_stacks(PhotoStack.objects.filter(photos__in=restoring), restoring)
        restored = restoring.update(
            in_trashcan=False, trashed_at=None, last_modified=timezone.now()
        )
        held = PhotoStack.objects.filter(pk__in=[stack.pk for stack in stacks])
        for stack in held.filter(hidden_primary).order_by("pk"):
            stack.auto_select_primary()
    return restored


# ``Photo.town``: longer town names are cut (none comes close).
TOWN_MAX_LENGTH = 200


def photo_town(geolocation_json: object) -> str:
    """``Photo.town`` for a place: its ``town_name``, "" without one."""
    return (town_name(geolocation_json) or "")[:TOWN_MAX_LENGTH]


# Large per-photo columns that list endpoints never render: defer them when a
# query loads whole photos only to show a cover or a hash.
HEAVY_PHOTO_COLUMNS = ("clip_embeddings", "exif_json", "geolocation_json")


def visible_photo_q(prefix: str = "") -> Q:
    """The photos ``Photo.visible`` keeps, as a ``Q``.

    ``prefix`` reaches them through a relation, e.g. ``"photos__"`` for an
    album's photo count, so a count agrees with the photos the album shows.
    """
    return (
        Q(**{f"{prefix}hidden": False})
        & Q(**{f"{prefix}thumbnail__aspect_ratio__isnull": False})
        & Q(**{f"{prefix}in_trashcan": False})
        & Q(**{f"{prefix}removed": False})
    )


# Written by queryset UPDATEs (``trash_photos``, ``restore_photos``,
# ``api.photos.files.remove_photo``, the bulk hide, archive, public and rating
# views) while scans and edits hold a photo they loaded before. A full-row
# ``Photo.save()`` writes one of them only when that instance changed it.
LIFECYCLE_FIELDS = frozenset(
    {
        "burst_state",
        "in_trashcan",
        "trashed_at",
        "removed",
        "removed_at",
        "hidden",
        "archived",
        "public",
        "rating",
        "rating_edits",
        "rating_edits_written",
        "rating_write_failures",
        "color_label",
        "pick",
        "file_writer",
        "file_writer_until",
        "unwritten_keywords",
        "keyword_edits",
        "keyword_write_failures",
    }
)


class LocationSource(models.TextChoices):
    """Where a photo's position (``Photo.location_source``) came from."""

    FILE = "file", "File"
    USER = "user", "User"


class CategorySource(models.TextChoices):
    """Who set a photo's media category flags (``Photo.category_source``).

    The detectors (a scan, Classify Media, OCR) change only an ``AUTO`` photo's
    flags; a correction in the lightbox pins them as ``USER``.
    """

    AUTO = "auto", "Detector"
    USER = "user", "User"


_PhotoManagerBase = models.Manager.from_queryset(PhotoQuerySet)


class VisiblePhotoManager(_PhotoManagerBase["Photo"]):
    def get_queryset(self) -> PhotoQuerySet:
        return PhotoQuerySet(self.model, using=self._db).filter(visible_photo_q())


class BurstState(models.IntegerChoices):
    NEW = 1, "Not looked at yet"
    KEPT_APART = 2, "Unstacked by the user"


class Photo(SyncedModel):
    # What ``GET /api/sync/photos/`` sends of the row (``PHOTO_VALUES``); its
    # ``has_motion`` comes from the main file.
    SYNCED_FIELDS = frozenset(
        {
            "image_hash",
            "owner",
            "main_file",
            "exif_timestamp",
            "timestamp",
            "added_on",
            "video",
            "video_length",
            "rating",
            "hidden",
            "archived",
            "is_screenshot",
            "is_document",
            "in_trashcan",
            "removed",
            "public",
            "exif_gps_lat",
            "exif_gps_lon",
        }
    )

    # UUID primary key (like Immich) - enables flexible asset management
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # Content hash for deduplication - unique per user
    # Format: MD5 hash + user_id (e.g., "abc123def456...789" + "1")
    image_hash = models.CharField(max_length=64, db_index=True)

    files = models.ManyToManyField(File)
    main_file = models.ForeignKey(
        File,
        related_name="main_photo",
        on_delete=models.SET_NULL,
        blank=False,
        null=True,
    )

    shares_main_file = models.BooleanField(default=False, db_default=False)
    burst_state = models.PositiveSmallIntegerField(
        choices=BurstState.choices, default=BurstState.NEW, blank=True, null=True
    )

    added_on = models.DateTimeField(null=False, blank=False, db_index=True)
    # When a scan or upload last read the file's metadata (EXIF and date) in
    # full. None while a read failed, so the next incremental scan reads the
    # file again instead of skipping it as known and unchanged (#2271).
    metadata_read_at = models.DateTimeField(null=True, blank=True)
    # When face detection last ran on the picture, or failed in a way asking
    # again would not change (#2199). None until then, and again after the
    # file is replaced: an incremental Scan Faces covers exactly those photos.
    faces_scanned_at = models.DateTimeField(null=True, blank=True)
    # Failed OCR calls since the last success; at OCR_MAX_FAILURES the photo
    # is left out of incremental OCR runs (#2736). An unreachable OCR
    # service is not counted.
    ocr_failures = models.PositiveSmallIntegerField(default=0)

    exif_gps_lat = models.FloatField(blank=True, null=True)
    exif_gps_lon = models.FloatField(blank=True, null=True)
    # Who set exif_gps_lat/lon (#2264). A scan replaces a position read from
    # the file ("file") when the file changes and clears it when the file's
    # GPS is gone; it never touches one the user set ("user"). NULL: not
    # known (rows from before the column): a scan may replace it, never clear it.
    location_source = models.CharField(
        max_length=8, blank=True, null=True, choices=LocationSource.choices
    )
    # The position geolocation_json was looked up for. The geolocation job
    # picks up every photo whose position differs from it, so a position a
    # scan changed gets its place whenever the photo was added.
    geocoded_lat = models.FloatField(blank=True, null=True)
    geocoded_lon = models.FloatField(blank=True, null=True)
    # The capture time: the wall clock where the photo was taken, tagged UTC.
    exif_timestamp = models.DateTimeField(blank=True, null=True, db_index=True)
    # The UTC offset of that wall clock in minutes east of UTC (-420 for
    # UTC-07:00) and the id of the date rule that read it (#2768). NULL where
    # no rule knew the offset, for a date set by hand, and on rows not scanned
    # or re-dated since the columns came.
    exif_timestamp_offset = models.SmallIntegerField(blank=True, null=True)
    exif_timestamp_source = models.IntegerField(blank=True, null=True)

    exif_json = models.JSONField(blank=True, null=True)

    geolocation_json = models.JSONField(blank=True, null=True, db_index=True)
    # The town of ``geolocation_json`` (``town_name``), "" without one. Kept
    # with it by ``save`` (also a save of ``update_fields`` that names
    # geolocation_json) and by a ``bulk_update`` that writes both; the public
    # gallery (#434) groups and filters by it without reading every place.
    town = models.CharField(
        max_length=TOWN_MAX_LENGTH, blank=True, default="", db_index=True
    )

    timestamp = models.DateTimeField(blank=True, null=True, db_index=True)
    rating = models.IntegerField(default=0, db_index=True)
    rating_edits = models.PositiveIntegerField(db_default=0, default=0)
    rating_edits_written = models.PositiveIntegerField(db_default=0, default=0)
    rating_write_failures = models.PositiveSmallIntegerField(db_default=0, default=0)
    color_label = models.CharField(
        max_length=6,
        choices=ColorLabel.choices,
        db_default=ColorLabel.NONE,
        default=ColorLabel.NONE,
        db_index=True,
    )
    pick = models.CharField(
        max_length=8,
        choices=Pick.choices,
        db_default=Pick.NONE,
        default=Pick.NONE,
        db_index=True,
    )
    file_writer = models.UUIDField(blank=True, null=True)
    file_writer_until = models.DateTimeField(blank=True, null=True)
    unwritten_keywords = models.JSONField(blank=True, null=True)
    keyword_edits = models.PositiveIntegerField(db_default=0, default=0)
    keyword_write_failures = models.PositiveSmallIntegerField(db_default=0, default=0)
    in_trashcan = models.BooleanField(default=False, db_index=True)
    # When the photo went to the trash; None outside it. Set and cleared only
    # by trash_photos/restore_photos. The trash retention purges by it.
    trashed_at = models.DateTimeField(blank=True, null=True, db_index=True)
    removed = models.BooleanField(default=False, db_index=True)
    # When ``remove_photo`` removed it; None otherwise. The removed-photo
    # cleanup purges the row 30 days later (``last_modified`` moves on
    # every write, so it is no clock).
    removed_at = models.DateTimeField(blank=True, null=True)
    hidden = models.BooleanField(default=False, db_index=True)
    # Archived (#545): off the timeline and Memories only. Unlike ``hidden``
    # it is not part of ``visible_photo_q``: an archived photo stays in its
    # albums, people, places, folders and search.
    archived = models.BooleanField(default=False, db_index=True)
    video = models.BooleanField(default=False)
    # Media category flags. ``category_source`` records who set them so a
    # rescan/backfill never clobbers a manual correction (``CategorySource``).
    is_screenshot = models.BooleanField(default=False, db_index=True)
    is_document = models.BooleanField(default=False, db_index=True)
    category_source = models.CharField(
        max_length=8, default=CategorySource.AUTO, choices=CategorySource.choices
    )
    video_length = models.TextField(blank=True, null=True)
    # What ffprobe said about a video's first stream and container, asked once
    # at scan time (see api.video.color.probe). NULL: never probed. "": probed,
    # and the file does not say -- an untagged transfer is SDR.
    video_codec = models.CharField(max_length=32, blank=True, null=True)
    video_pixel_format = models.CharField(max_length=32, blank=True, null=True)
    video_color_transfer = models.CharField(max_length=32, blank=True, null=True)
    video_container = models.CharField(max_length=64, blank=True, null=True)
    # "equirectangular" for a 360° photo sphere, NULL for a flat photo (#483).
    # Read at scan time (api.metadata.projection); on the photo rather than
    # PhotoMetadata so the grid's tile badge costs no join.
    projection_type = models.CharField(max_length=32, blank=True, null=True)
    size = models.BigIntegerField(default=0)
    # Metadata fields (camera, lens, fstop, etc.) moved to PhotoMetadata model
    # See migration 0103_remove_photo_metadata_fields.py

    owner = models.ForeignKey(
        User, on_delete=models.SET(get_deleted_user), default=None
    )

    shared_to = models.ManyToManyField(User, related_name="photo_shared_to")

    public = models.BooleanField(default=False, db_index=True)

    # Use JSONField for database compatibility (works with both PostgreSQL and SQLite)
    clip_embeddings = models.JSONField(blank=True, null=True)

    clip_embeddings_magnitude = models.FloatField(blank=True, null=True)
    # The model behind clip_embeddings (api.search.semantic.OPENCLIP), or an
    # earlier model whose embedding still waits to be re-embedded; NULL for
    # embeddings stored before the column, which are all CLIP ViT-B/32.
    clip_embeddings_model = models.CharField(max_length=32, blank=True, null=True)
    last_modified = models.DateTimeField(auto_now=True)

    # Perceptual hash for duplicate detection (pHash algorithm)
    perceptual_hash = models.CharField(
        max_length=64, blank=True, null=True, db_index=True
    )

    # Organizational photo stacks (RAW+JPEG pairs, bursts, brackets, live photos, manual)
    # A photo can belong to multiple stacks of different types simultaneously
    stacks = models.ManyToManyField(
        PhotoStack,
        blank=True,
        related_name="photos",
    )

    # Duplicate groups (exact copies, visual duplicates)
    # Separate from stacks because duplicates are about cleanup, not organization
    duplicates = models.ManyToManyField(
        Duplicate,
        blank=True,
        related_name="photos",
    )

    # Sub-second timestamp precision for burst detection
    # Stores the fractional seconds from EXIF:SubSecTimeOriginal
    exif_timestamp_subsec = models.CharField(max_length=10, blank=True, null=True)

    # Camera image sequence number (for burst/sequence detection)
    # From EXIF:ImageNumber or MakerNotes
    image_sequence_number = models.IntegerField(blank=True, null=True)

    # User-controlled orientation override, numbered 1–8 like EXIF Orientation
    # (but 6 and 8 render swapped, a turn counter-clockwise for 6, see
    # ``api.thumbnails.render.apply_local_orientation``).
    # Stored as the *additional* rotation applied on top of whatever pyvips
    # auto-orientation produces from the file's own EXIF tag.  Defaults to 1
    # (identity – no extra rotation).  The value is updated by the rotate
    # endpoint and is applied when regenerating thumbnails.
    local_orientation = models.IntegerField(default=1)

    objects = PhotoQuerySet.as_manager()
    visible = VisiblePhotoManager()

    class Meta:
        indexes = [
            # Keyset pagination for the delta-sync photo feed (doc 04 §3):
            # WHERE (last_modified, id) > (:c1, :c2) ORDER BY last_modified, id.
            # The UUID pk is the tie-break, same trap as PR #1935.
            models.Index(fields=["last_modified", "id"], name="photo_sync_keyset_idx"),
            # The date list and the album counts read every photo of the
            # owner with these flags: an index-only scan instead of the wide
            # api_photo heap (from the Rust experiment's date list work).
            models.Index(
                fields=["owner", "id"],
                include=["hidden", "in_trashcan"],
                name="photo_owner_visible_idx",
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["owner", "main_file"],
                condition=Q(main_file__isnull=False, shares_main_file=False),
                name="one_photo_per_main_file",
            ),
        ]

    def get_clip_embeddings(self) -> list[float] | None:
        """Get clip embeddings as a list, regardless of storage format"""
        if not self.clip_embeddings:
            return None

        # Handle case where embeddings might be stored as JSON string
        if isinstance(self.clip_embeddings, str):
            try:
                import json

                return json.loads(self.clip_embeddings)
            except json.JSONDecodeError, TypeError:
                return None

        return self.clip_embeddings

    # The LIFECYCLE_FIELDS values this instance was loaded or last saved with.
    _lifecycle_loaded: dict[str, object] | None = None

    @classmethod
    def from_db(
        cls,
        db: str | None,
        field_names: Collection[str],
        values: Collection[object],
        *,
        fetch_mode: FetchMode | None = None,
    ) -> Self:
        instance = super().from_db(db, field_names, values, fetch_mode=fetch_mode)
        instance._remember_lifecycle(LIFECYCLE_FIELDS)
        return instance

    def refresh_from_db(
        self,
        using: str | None = None,
        fields: Iterable[str] | None = None,
        from_queryset: QuerySet[Photo] | None = None,
    ) -> None:
        fields = None if fields is None else list(fields)
        super().refresh_from_db(using, fields, from_queryset)
        self._remember_lifecycle(LIFECYCLE_FIELDS if fields is None else fields)

    def _remember_lifecycle(self, fields: Iterable[str]) -> None:
        loaded = dict(self._lifecycle_loaded or {})
        for name in LIFECYCLE_FIELDS.intersection(fields):
            if name in self.__dict__:
                loaded[name] = self.__dict__[name]
        self._lifecycle_loaded = loaded

    def _lifecycle_changed(self, name: str) -> bool:
        loaded = self._lifecycle_loaded or {}
        return name not in loaded or self.__dict__.get(name) != loaded[name]

    def _whole_row_fields(self) -> list[str]:
        """What a full-row save of an existing row writes: every loaded
        column, but a lifecycle flag only where this instance changed it."""
        deferred = self.get_deferred_fields()
        return [
            field.name
            for field in self._meta.concrete_fields
            if not field.primary_key
            and field.attname not in deferred
            and (
                field.name not in LIFECYCLE_FIELDS
                or self._lifecycle_changed(field.name)
            )
        ]

    def save(self, *args: Any, **kwargs: Any) -> None:
        """Save the photo; a full-row save of a loaded row keeps the lifecycle.

        A scan holds the instance for the whole read of the file while the
        user trashes, hides or rates the photo through a queryset UPDATE;
        writing that instance whole put the old flags back (a trashed photo
        came back, a rating was lost). So a save without ``update_fields``
        writes ``LIFECYCLE_FIELDS`` only where this instance changed them.
        """
        # The town goes with the place it is read from, never on its own.
        self.town = photo_town(self.geolocation_json)
        update_fields = kwargs.get("update_fields")
        if update_fields is not None and "geolocation_json" in update_fields:
            kwargs["update_fields"] = [*update_fields, "town"]
        if (
            update_fields is None
            and not self._state.adding
            and self._lifecycle_loaded is not None
            and not kwargs.get("force_insert")
        ):
            kwargs["update_fields"] = self._whole_row_fields()
        super().save(*args, **kwargs)
        written = kwargs.get("update_fields")
        self._remember_lifecycle(LIFECYCLE_FIELDS if written is None else written)

    def __str__(self) -> str:
        main_file_path = (
            self.main_file.path if self.main_file is not None else "No main file"
        )
        return f"{self.image_hash} - {self.owner} - {main_file_path}"
