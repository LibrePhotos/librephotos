"""Flat, cheap serializers for the mobile-v2 delta-sync feeds (doc 04 §3).

These deliberately avoid DRF ``ModelSerializer`` machinery: every feed is built
from a ``.values()``/annotated queryset and each row is turned into a plain dict
by a module-level function. No per-row DB access, no N+1. The output columns
mirror the client's ``remote_*`` tables (doc 02 §1).
"""

from datetime import datetime
from typing import Any

from rest_framework import serializers

from api.drf.params import ClampedIntegerField
from api.sharing.grants import ALWAYS, NEVER, FieldRules, LibraryGrant, redact

# Rows per page of a feed. The mobile app asks for MAX_PAGE_SIZE on purpose
# (apps/mobile/src/sync/remote/delta.ts); a larger page_size is clamped to it.
DEFAULT_PAGE_SIZE = 500
MAX_PAGE_SIZE = 1000


class SyncQuery(serializers.Serializer[None]):
    cursor = serializers.CharField(
        required=False,
        allow_blank=True,
        help_text="The stored resume_cursor; none for a seed pull",
    )
    page_size = ClampedIntegerField(
        default=DEFAULT_PAGE_SIZE,
        lowest=1,
        highest=MAX_PAGE_SIZE,
        help_text=f"Rows per page (at most {MAX_PAGE_SIZE})",
    )


def to_ms(dt: datetime | None) -> int | None:
    """UTC datetime -> integer milliseconds since epoch, or None."""
    if dt is None:
        return None
    return int(dt.timestamp() * 1000)


def dominant_hex(raw: str | None) -> str | None:
    """Thumbnail.dominant_color is stored as ``"[r, g, b]"``; emit ``#rrggbb``."""
    if not raw:
        return None
    try:
        inner = raw[1:-1]
        r, g, b = (int(x) for x in inner.split(", "))
        return f"#{r:02x}{g:02x}{b:02x}"
    except ValueError, TypeError, IndexError:
        return None


def _video_length_ms(raw: str | None) -> int | None:
    if not raw:
        return None
    try:
        return int(float(raw) * 1000)
    except ValueError, TypeError:
        return None


def _trimmed_length_ms(row: dict[str, Any]) -> int | None:
    start, end = row.get("edit__trim_start"), row.get("edit__trim_end")
    if not row["video"] or start is None or end is None:
        return None
    return int((end - start) * 1000)


# --------------------------------------------------------------------------- #
# Photo summary
# --------------------------------------------------------------------------- #
# Field list consumed by the delta photo view's ``.values(*PHOTO_VALUES)`` call.
PHOTO_VALUES = (
    "id",
    "image_hash",
    "owner_id",
    "exif_timestamp",
    "timestamp",
    "added_on",
    "last_modified",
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
    "thumbnail__aspect_ratio",
    "thumbnail__dominant_color",
    "thumbnail__thumbhash",
    "search_instance__search_location",
    "owner__favorite_min_rating",
    "edit__trim_start",
    "edit__trim_end",
)


def serialize_photo_row(row: dict[str, Any]) -> dict[str, Any]:
    """Turn one ``.values()`` dict (annotated with ``has_motion``) into a
    flat wire dict matching the client's ``remote_photo`` columns."""
    min_rating = row.get("owner__favorite_min_rating") or 0
    if row["video"]:
        media_type = "video"
    elif row.get("has_motion"):
        media_type = "motion"
    else:
        media_type = "image"
    return {
        "id": str(row["id"]),
        "image_hash": row["image_hash"],
        "owner_id": row["owner_id"],
        # ``Photo.exif_timestamp`` is the photo's effective capture time: the
        # scan writes the extracted EXIF date there, and a user-supplied or
        # device-supplied date arrives via ``Photo.timestamp`` and is folded in
        # by the datetime rules (see api.metadata.photo_datetime.extract_date_time and
        # apply_device_timestamp_fallback). ``Photo.timestamp`` on its own is
        # only the *input* override and is null on almost every photo, so
        # reading it alone made every scanned photo look undated. Keep it as the
        # fallback for a photo whose override has not been folded in yet.
        "timestamp": to_ms(row["exif_timestamp"] or row["timestamp"]),
        "added_on": to_ms(row["added_on"]),
        "last_modified": to_ms(row["last_modified"]),
        "type": media_type,
        "video_length_ms": _trimmed_length_ms(row)
        or _video_length_ms(row["video_length"]),
        "rating": row["rating"],
        "is_favorite": bool(min_rating and row["rating"] >= min_rating),
        "hidden": bool(row["hidden"]),
        "archived": bool(row["archived"]),
        "is_screenshot": bool(row["is_screenshot"]),
        "is_document": bool(row["is_document"]),
        "in_trashcan": bool(row["in_trashcan"]),
        "removed": bool(row["removed"]),
        "is_public": bool(row["public"]),
        "aspect_ratio": row["thumbnail__aspect_ratio"],
        "latitude": row["exif_gps_lat"],
        "longitude": row["exif_gps_lon"],
        "search_location": row["search_instance__search_location"] or "",
        "dominant_color": dominant_hex(row["thumbnail__dominant_color"]),
        "thumbhash": row["thumbnail__thumbhash"],
    }


# What a library share's recipient gets of each ``serialize_photo_row`` field,
# the rules of ``api.sharing.grants.DETAIL_FIELDS`` under the feed's names.
# A field missing here is hidden from recipients.
PHOTO_ROW_FIELDS: FieldRules = {
    "id": (ALWAYS, None),
    "image_hash": (ALWAYS, None),
    "owner_id": (ALWAYS, None),
    "timestamp": ("timestamps", None),
    "added_on": ("users", None),
    "last_modified": (ALWAYS, None),
    "type": (ALWAYS, None),
    "video_length_ms": (ALWAYS, None),
    "rating": (NEVER, 0),
    "is_favorite": (NEVER, False),
    "hidden": (ALWAYS, None),
    "archived": ("users", False),
    "is_screenshot": (ALWAYS, None),
    "is_document": (ALWAYS, None),
    "in_trashcan": (ALWAYS, None),
    "removed": (ALWAYS, None),
    "is_public": (NEVER, False),
    "aspect_ratio": (ALWAYS, None),
    "latitude": ("location", None),
    "longitude": ("location", None),
    "search_location": ("location", ""),
    "dominant_color": (ALWAYS, None),
    "thumbhash": (ALWAYS, None),
}


PLACEHOLDER_WITHHELD = "placeholder_withheld"


def serialize_shared_photo_row(
    row: dict[str, Any], grant: LibraryGrant | None, viewer_id: int | None = None
) -> dict[str, Any]:
    """``serialize_photo_row`` for a photo of someone who shares their
    library with the requester: the share's switches decide, as they do for
    the photo's detail (GHSA-9j7w-vxf9-x93c). ``grant`` None leaves the row
    whole (the requester's own photo, or one shared without a library share).
    """
    data = serialize_photo_row(row)
    if grant is not None:
        redact(data, PHOTO_ROW_FIELDS, grant)
    if row.get(PLACEHOLDER_WITHHELD) and row["owner_id"] != viewer_id:
        data["dominant_color"] = None
        data["thumbhash"] = None
    return data


# --------------------------------------------------------------------------- #
# Person
# --------------------------------------------------------------------------- #
PERSON_VALUES = (
    "id",
    "name",
    "kind",
    "face_count",
    "hidden",
    "cover_photo__image_hash",
    "last_modified",
)


def serialize_person_row(row: dict[str, Any]) -> dict[str, Any]:
    cover = row["cover_photo__image_hash"]
    return {
        "id": row["id"],
        "name": row["name"],
        "kind": row["kind"],
        "face_count": row["face_count"],
        "hidden": row["hidden"],
        # The cover the user chose, else null. Kept as is for older apps.
        "cover_photo_hash": cover,
        # The cover the People list shows (PersonSerializer.face_photo_url):
        # the chosen one, else the first face's photo, else null. The mobile
        # seed reads the list, so the delta feed has to agree with it.
        "effective_cover_hash": cover or row.get("first_face_photo_hash") or None,
        "last_modified": to_ms(row["last_modified"]),
    }


# --------------------------------------------------------------------------- #
# Albums
# --------------------------------------------------------------------------- #
USER_ALBUM_VALUES = (
    "id",
    "title",
    "owner_id",
    "favorited",
    "cover_photo_id",
    "cover_photo__image_hash",
    "created_on",
    "last_modified",
)


def serialize_user_album_row(
    row: dict[str, Any], photo_ids: list[str], shared: bool
) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "owner_id": row["owner_id"],
        "favorited": bool(row["favorited"]),
        "shared": int(shared),
        "cover_hash": row["cover_photo__image_hash"],
        "photo_count": len(photo_ids),
        "created_on": to_ms(row["created_on"]),
        "last_modified": to_ms(row["last_modified"]),
        "photo_ids": photo_ids,
    }


AUTO_ALBUM_VALUES = (
    "id",
    "title",
    "timestamp",
    "favorited",
    "last_modified",
    "cover_photo__image_hash",
)


def serialize_auto_album_row(
    row: dict[str, Any], photo_ids: list[str], cover_hash: str | None
) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "timestamp": to_ms(row["timestamp"]),
        "favorited": bool(row["favorited"]),
        "photo_count": len(photo_ids),
        # The cover the owner picked (#429), else the first photo's.
        "cover_hash": row["cover_photo__image_hash"] or cover_hash,
        "last_modified": to_ms(row["last_modified"]),
        "photo_ids": photo_ids,
    }


# Thing / place / tag: mirror only the list (photo_count + cover hashes), not
# membership (doc 02 §1).
def serialize_named_album_row(
    row: dict[str, Any],
    cover_hashes: list[str],
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": row["id"],
        "title": row["title"],
        "photo_count": row["photo_count"],
        "cover_hashes": cover_hashes,
        "last_modified": to_ms(row["last_modified"]),
    }
    if extra:
        out.update(extra)
    return out


# --------------------------------------------------------------------------- #
# Sharing surface (shared_user rows)
# --------------------------------------------------------------------------- #
SHARED_USER_VALUES = (
    "id",
    "username",
    "first_name",
    "last_name",
    "avatar",
    "last_modified",
)


def serialize_shared_user_row(row: dict[str, Any]) -> dict[str, Any]:
    avatar = row.get("avatar")
    return {
        "id": row["id"],
        "username": row["username"],
        "first_name": row["first_name"],
        "last_name": row["last_name"],
        "avatar_url": (f"/media/{avatar}" if avatar else None),
        "last_modified": to_ms(row["last_modified"]),
    }
