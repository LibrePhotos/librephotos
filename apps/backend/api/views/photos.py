import logging
import os
import uuid
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import F, Prefetch, Q, QuerySet
from django.http import FileResponse
from django.utils import timezone
from drf_spectacular.utils import (
    OpenApiParameter,
    OpenApiResponse,
    OpenApiTypes,
    extend_schema,
    extend_schema_view,
)
from rest_framework import filters, mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import (
    APIException,
    NotFound,
    PermissionDenied,
    ValidationError,
)
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.permissions import IsOwnerOrReadOnly, IsPhotoOrAlbumSharedTo
from api.albums.member_grants import photos_seen_through_albums, seen_links
from api.albums.timeline_filter import timeline_filter_q
from api.classification import captioning
from api.drf.exceptions import (
    Conflict,
    SelectionChanged,
    ServiceUnavailable,
    TurnMovedOn,
)
from api.drf.pagination import DefaultPagination
from api.drf.params import parse_body, parse_query
from api.drf.request_user import request_user, scope_user
from api.editing.renditions import EditMovedOnError
from api.jobs.queue import JobStep
from api.jobs.start import enqueue_for_request
from api.metadata import edits
from api.metadata.library_write import (
    FACE_TAGS,
    WRITE_TYPES,
    count_photos_to_write,
    photos_to_write,
    types_written_for,
    write_library_metadata,
)
from api.metadata.photo_writer import rotate_photo, write_target
from api.mime import mime_type
from api.models import AlbumUser, DeletionLog, Face, LongRunningJob, Photo, User
from api.models.album_thing import (
    album_thing_ids_for_photos,
    refresh_album_thing_photo_counts,
)
from api.models.person import person_ids_for_photos, refresh_person_face_counts
from api.models.photo import (
    CategorySource,
    restore_photos,
    shared_library_q,
    trash_photos,
)
from api.models.photo_caption import PhotoCaption
from api.models.tag import refresh_tag_photo_counts, tag_ids_for_photos
from api.photos.files import free_for_main, remove_photos
from api.photos.photo_keys import PhotoKeys
from api.photos.trash_snapshot import digest_of, one_read, snapshot_of, trashed_by
from api.photos.turn_state import TurnMovedOnError, current_turn
from api.runtime.features import feature_enabled
from api.runtime.ml_models import (
    ask_for_captioning_model,
    captioning_model_exists,
    captioning_model_selected,
    start_model_download,
)
from api.search.metadata_filter import no_location_q, not_in_own_album_q
from api.serializers.album_user import (
    AlbumUserListSerializer,
    with_album_user_list_relations,
)
from api.serializers.photos import (
    BulkPhotoMutationResponse,
    DeletePhotosResponse,
    PhotoCaptionRequest,
    PhotoDetailsSummarySerializer,
    PhotoEditSerializer,
    PhotoMediaQuery,
    PhotoSelectionRequest,
    PhotoSerializer,
    PhotoSummarySerializer,
    PurgePhotosRequest,
    RecentlyAddedPhotosSerializer,
    RestorePhotoRatingsRequest,
    RotatePhotoRequest,
    RotatePhotoResponse,
    SaveMetadataRequest,
    SavePhotoCaptionRequest,
    SetMainFileRequest,
    SetMainFileResponse,
    SetPhotosArchivedRequest,
    SetPhotosCategoryRequest,
    SetPhotosColorLabelRequest,
    SetPhotosDeletedRequest,
    SetPhotosFavoriteRequest,
    SetPhotosHiddenRequest,
    SetPhotosPickRequest,
    SetPhotosPublicRequest,
    SetPhotosRatingRequest,
    SetPhotosSharedRequest,
    StatusResponse,
    WriteMetadataPreviewSerializer,
    WriteMetadataStartedSerializer,
    with_photo_summary_relations,
)
from api.sharing.indirect import photos_seen_indirectly
from api.timeline.photos import listed_q
from api.views.custom_api_view import ListViewSet

logger = logging.getLogger(__name__)

# How long a client waits before asking for a caption again while the
# captioning model downloads (the Retry-After of the 503).
CAPTION_MODEL_RETRY_AFTER_SECONDS = 60


def _get_photo_filter_kwargs(lookup_value: str) -> dict[str, str]:
    """Return filter kwargs for looking up a photo by UUID or image_hash.

    UUID format is 36 chars with 4 hyphens (e.g. 123e4567-e89b-12d3-a456-426614174000).
    Image hash is a 32-char MD5 hex string (backward compatibility).
    """
    is_uuid_format = len(lookup_value) == 36 and lookup_value.count("-") == 4
    if is_uuid_format:
        try:
            uuid.UUID(lookup_value)  # validate; raises ValueError if malformed
            return {"pk": lookup_value}
        except ValueError, AttributeError:
            pass
    return {"image_hash": lookup_value}


def _get_owned_photo(image_hash: str, user: User) -> Photo | None:
    """Return the user's photo for ``image_hash``, or None if there is none."""
    try:
        return Photo.objects.owned_by(user).get(image_hash=image_hash)
    except Photo.DoesNotExist:
        return None
    except Photo.MultipleObjectsReturned:
        return Photo.objects.owned_by(user).filter(image_hash=image_hash).first()


def _detect_content_type(path: str) -> str:
    """Return the MIME type of a file, falling back to a generic binary type."""
    try:
        return mime_type(path)
    except Exception:
        return "application/octet-stream"


def _media_filtered_photos(request: Request) -> QuerySet[Photo]:
    """The requester's visible photos narrowed by the ``PhotoMediaQuery`` flags.

    Only the explicit flags are read, so a saved timeline default (which
    applies to ``/`` only) never filters these lists.
    """
    media = parse_query(request, PhotoMediaQuery)
    return Photo.visible.owned_by(scope_user(request)).filter(
        *timeline_filter_q(request.user, media)
    )


class RecentlyAddedPhotoListViewSet(ListViewSet):
    """Every photo added on the day of the latest upload, in one answer.

    With a media filter, the day is the latest upload day of a matching photo.
    """

    permission_classes = (IsAuthenticated,)
    serializer_class = PhotoSummarySerializer
    pagination_class = None

    def get_queryset(self) -> QuerySet[Photo]:
        latest_photo = self._get_latest_photo()
        if latest_photo is None:
            return Photo.objects.none()
        latest_date = latest_photo.added_on

        return with_photo_summary_relations(
            _media_filtered_photos(self.request).filter(
                Q(thumbnail__aspect_ratio__isnull=False)
                & Q(added_on__date=latest_date.date())
            )
        ).order_by("-added_on")

    @extend_schema(
        parameters=[PhotoMediaQuery], responses=RecentlyAddedPhotosSerializer
    )
    def list(self, *args: Any, **kwargs: Any) -> Response:
        queryset = self.get_queryset()
        latest_photo = self._get_latest_photo()
        latest_date = latest_photo.added_on if latest_photo else None
        serializer = PhotoSummarySerializer(
            queryset, many=True, context={"request": self.request}
        )
        return Response({"date": latest_date, "results": serializer.data})

    def _get_latest_photo(self) -> Photo | None:
        if not hasattr(self, "_latest_photo"):
            self._latest_photo = (
                _media_filtered_photos(self.request)
                .only("added_on")
                .order_by("-added_on")
                .first()
            )
        return self._latest_photo


class NoTimestampPhotoViewSet(ListViewSet):
    """The photos without a capture time, first added first, a page at a time."""

    permission_classes = (IsAuthenticated,)
    serializer_class = PhotoSummarySerializer
    pagination_class = DefaultPagination
    filter_backends = (filters.SearchFilter,)
    search_fields = [
        "search_instance__search_captions",
        "search_instance__search_location",
        "faces__person__name",
    ]

    def get_queryset(self) -> QuerySet[Photo]:
        return with_photo_summary_relations(
            _media_filtered_photos(self.request).filter(exif_timestamp=None)
        ).order_by("added_on")

    @extend_schema(parameters=[PhotoMediaQuery])
    def list(self, *args: Any, **kwargs: Any) -> Response:
        return super().list(*args, **kwargs)


class NoLocationPhotoViewSet(ListViewSet):
    """The requester's photos without GPS coordinates, oldest added first.

    Takes the same media filter as the No timestamp list (``PhotoMediaQuery``).

    A photo whose coordinates did not reverse geocode still has a location, so
    only a missing latitude or longitude counts, not an empty
    ``geolocation_json``.
    """

    permission_classes = (IsAuthenticated,)
    serializer_class = PhotoSummarySerializer
    pagination_class = DefaultPagination
    filter_backends = (filters.SearchFilter,)
    search_fields = [
        "search_instance__search_captions",
        "search_instance__search_location",
        "faces__person__name",
    ]

    def get_queryset(self) -> QuerySet[Photo]:
        return with_photo_summary_relations(
            _media_filtered_photos(self.request).filter(no_location_q())
        ).order_by("added_on")

    @extend_schema(parameters=[PhotoMediaQuery])
    def list(self, *args: Any, **kwargs: Any) -> Response:
        return super().list(*args, **kwargs)


class NoAlbumPhotoViewSet(ListViewSet):
    """The photos in none of the requester's own albums, newest first (#530).

    Albums other users share with the requester do not count. Select-all on
    this list sends ``no_album`` to ``build_photo_queryset``, which applies
    the same ``not_in_own_album_q``.
    """

    permission_classes = (IsAuthenticated,)
    serializer_class = PhotoSummarySerializer
    pagination_class = DefaultPagination

    def get_queryset(self) -> QuerySet[Photo]:
        user = scope_user(self.request)
        return with_photo_summary_relations(
            _media_filtered_photos(self.request).filter(not_in_own_album_q(user))
        ).order_by(F("exif_timestamp").desc(nulls_last=True), "-added_on", "pk")

    @extend_schema(parameters=[PhotoMediaQuery])
    def list(self, *args: Any, **kwargs: Any) -> Response:
        return super().list(*args, **kwargs)


class PublicPhotoListViewSet(ListViewSet):
    """The requester's own public photos, newest first, a page at a time (#2686).

    The Sharing overview previews the first few (``?page_size=``) and shows
    the page's ``count``, instead of reading the public day list, whose days
    are placeholders until their page loads. Only the requester's photos:
    another user's public photos are on that user's public page.
    """

    permission_classes = (IsAuthenticated,)
    serializer_class = PhotoSummarySerializer
    pagination_class = DefaultPagination

    def get_queryset(self) -> QuerySet[Photo]:
        return with_photo_summary_relations(
            Photo.visible.owned_by(scope_user(self.request)).filter(public=True)
        ).order_by(F("exif_timestamp").desc(nulls_last=True), "-added_on", "pk")


class BulkPhotoMutationView(APIView):
    """Set one flag on many of the requester's photos in a single UPDATE.

    The body carries the new value under ``value_field`` and names the photos
    either as ``image_hashes`` or as ``select_all`` with a ``query`` (and
    optional ``excluded_hashes``) for ``build_photo_queryset``. Only photos the
    requester owns are touched. A subclass declares the field, which photos
    the value would change (``differs``) and the columns it sets
    (``new_values``, or a ``write`` of its own).

    The answer is ``count`` (photos changed) and, for ``image_hashes``, the
    hashes that changed and those that already had the value. It used to carry
    a full ``PhotoSerializer`` payload per photo, whose ``similar_photos`` asks
    the similarity sidecar over HTTP: one call per photo, inside the request.
    """

    permission_classes = (IsAuthenticated,)

    #: The body: the photo selection plus ``value_field``. drf-spectacular
    #: documents the request from it.
    serializer_class: type[PhotoSelectionRequest]
    #: Request key carrying the new value. Each subclass sets it.
    value_field: str
    #: The flag's name in the missing-photo warning ("set photo X to ...").
    flag_name: str
    #: What happened to a photo, by new value, for log lines.
    past_tense = {True: "changed", False: "changed"}
    #: Hiding or trashing a photo takes it out of its tags', thing albums' and
    #: people's counts, and a queryset UPDATE fires no signal to say so.
    refreshes_tag_counts = False
    #: In ``select_all`` mode, touch (and count) only photos whose state
    #: differs rather than every photo the query matches.
    select_all_only_changed = False

    def differs(self, user: User, value: object) -> Q:
        """A ``Q`` matching the photos that ``value`` would change."""
        raise NotImplementedError

    def new_values(self, user: User, value: object) -> dict[str, object]:
        """The columns to UPDATE, besides ``last_modified``."""
        raise NotImplementedError

    def write(self, user: User, photos: QuerySet[Photo], value: object) -> int:
        """The UPDATE itself: ``new_values`` plus ``last_modified``."""
        return photos.update(
            **self.new_values(user, value), last_modified=timezone.now()
        )

    def apply(self, user: User, photos: QuerySet[Photo], value: object) -> int:
        """UPDATE ``photos`` to ``value``; return the number of rows changed."""
        if self.refreshes_tag_counts:
            affected_tag_ids = tag_ids_for_photos(photos)
            affected_thing_ids = album_thing_ids_for_photos(photos)
            affected_person_ids = person_ids_for_photos(photos)
        count = self.write(user, photos, value)
        if self.refreshes_tag_counts:
            refresh_tag_photo_counts(affected_tag_ids)
            refresh_album_thing_photo_counts(affected_thing_ids)
            refresh_person_face_counts(affected_person_ids)
        return count

    @extend_schema(responses=BulkPhotoMutationResponse)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        # The value is a JSON boolean unless the subclass's serializer says
        # otherwise: a string is refused rather than read by truthiness, since
        # "false" would otherwise trash or hide photos.
        data = parse_body(request, self.serializer_class)
        value = data[self.value_field]
        if data["select_all"]:
            self.check_select_all(value)
            return self._post_select_all(user, data, value)
        return self._post_hashes(user, data["image_hashes"], value)

    def check_select_all(self, value: object) -> None:
        """Hook: raise ``ValidationError`` if ``value`` may not be applied by
        select_all."""

    def _post_select_all(
        self, user: User, data: dict[str, Any], value: object
    ) -> Response:
        from api.photos.selection import build_photo_queryset

        photos = build_photo_queryset(user, data["query"])
        excluded_hashes = data["excluded_hashes"]
        if excluded_hashes:
            photos = photos.exclude(image_hash__in=excluded_hashes)
        if self.select_all_only_changed:
            photos = photos.filter(self.differs(user, value))

        count = self.apply(user, photos, value)
        logger.info(
            "%s photos were %s via select_all for user %s.",
            count,
            self.past_tense[bool(value)],
            user.id,
        )
        return Response({"status": True, "count": count})

    def _post_hashes(
        self, user: User, image_hashes: list[str], value: object
    ) -> Response:
        # A key is a photo's image_hash, or its id (PhotoKeys).
        keys = PhotoKeys(image_hashes)
        owned = Photo.objects.owned_by(user).filter(keys.q())
        found = keys.keys_of(owned.values_list("pk", "image_hash"))
        differing = owned.filter(self.differs(user, value))
        changing = keys.keys_of(differing.values_list("pk", "image_hash"))
        requested = keys.keys
        updated_hashes = [h for h in requested if h in changing]
        not_updated_hashes = [h for h in requested if h in found - changing]
        ratings = self.change(
            user,
            Photo.objects.owned_by(user).filter(PhotoKeys(updated_hashes).q()),
            value,
            keys,
        )

        for missing_hash in set(requested) - found:
            logger.warning(
                "Could not set photo %s to %s. "
                "It does not exist or is not owned by user.",
                missing_hash,
                self.flag_name,
            )
        logger.info(
            "%s photos were %s. %s photos already were.",
            len(updated_hashes),
            self.past_tense[bool(value)],
            len(not_updated_hashes),
        )
        return Response(
            {
                "status": True,
                "count": len(updated_hashes),
                "updated_hashes": updated_hashes,
                "not_updated_hashes": not_updated_hashes,
                # Released clients (UhuruPhotos) require the key that held
                # the changed photos before 1.2.0.
                "results": [],
                **ratings,
            }
        )

    def change(
        self, user: User, photos: QuerySet[Photo], value: object, keys: PhotoKeys
    ) -> dict[str, object]:
        self.apply(user, photos, value)
        return {}


class SetPhotosDeleted(BulkPhotoMutationView):
    serializer_class = SetPhotosDeletedRequest
    value_field = "deleted"
    flag_name = "deleted"
    past_tense = {True: "moved to trash", False: "restored from trash"}
    refreshes_tag_counts = True

    def differs(self, user: User, value: object) -> Q:
        # A removed photo stays in the trash (``restore_photos``).
        return ~Q(in_trashcan=value) & Q(removed=False)

    def write(self, user: User, photos: QuerySet[Photo], value: object) -> int:
        # Through the trash helpers, which set and clear trashed_at with it.
        return trash_photos(photos) if value else restore_photos(photos)


class SetPhotosFavorite(BulkPhotoMutationView):
    serializer_class = SetPhotosFavoriteRequest
    value_field = "favorite"
    flag_name = "favorite"
    past_tense = {True: "added to favorites", False: "removed from favorites"}
    select_all_only_changed = True

    def differs(self, user: User, value: object) -> Q:
        if value:
            return Q(rating__lt=user.favorite_min_rating)
        return Q(rating__gte=user.favorite_min_rating)

    def apply(self, user: User, photos: QuerySet[Photo], value: object) -> int:
        return len(edits.set_favorite(photos, bool(value), user))

    def change(
        self, user: User, photos: QuerySet[Photo], value: object, keys: PhotoKeys
    ) -> dict[str, object]:
        changes = {
            change.photo_id: change
            for change in edits.set_favorite(photos, bool(value), user)
        }
        previous_ratings = {}
        new_ratings = {}
        named = Photo.objects.owned_by(user).filter(keys.q())
        for pk, image_hash, rating in named.values_list("pk", "image_hash", "rating"):
            key = keys.key_of(pk, image_hash)
            if pk in changes:
                previous_ratings[key] = changes[pk].old
                new_ratings[key] = changes[pk].new
            else:
                new_ratings[key] = rating
        answer: dict[str, object] = {
            "previous_ratings": previous_ratings,
            "new_ratings": new_ratings,
        }
        given = {change.new for change in changes.values()}
        if len(given) == 1:
            answer["new_rating"] = given.pop()
        return answer


class RestorePhotoRatings(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=RestorePhotoRatingsRequest, responses=BulkPhotoMutationResponse
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        data = parse_body(request, RestorePhotoRatingsRequest)
        keys = PhotoKeys(data["ratings"])
        owned = Photo.objects.owned_by(user)
        key_of = {
            pk: keys.key_of(pk, image_hash)
            for pk, image_hash in owned.filter(keys.q()).values_list("pk", "image_hash")
        }
        new_ratings = data.get("new_ratings")
        if new_ratings is None:
            new_ratings = dict.fromkeys(data["ratings"], data["rated_as"])
        restored = edits.restore_ratings(
            owned,
            {pk: data["ratings"][key] for pk, key in key_of.items()},
            user,
            rated_as={pk: new_ratings[key] for pk, key in key_of.items()},
        )
        return Response(
            {
                "status": True,
                "count": len(restored),
                "updated_hashes": [key_of[pk] for pk in key_of if pk in restored],
                "not_updated_hashes": [
                    key_of[pk] for pk in key_of if pk not in restored
                ],
            }
        )


@extend_schema_view(
    post=extend_schema(
        description="Give photos a star rating from 0 (none) to 5. Takes "
        "image_hashes only, not select_all.",
    )
)
class SetPhotosRating(BulkPhotoMutationView):
    serializer_class = SetPhotosRatingRequest
    value_field = "rating"
    flag_name = "rating"
    past_tense = {True: "rated", False: "unrated"}
    MAX_RATING = 5

    def check_select_all(self, value: object) -> None:
        raise ValidationError({"select_all": "Rating takes image_hashes only."})

    def differs(self, user: User, value: object) -> Q:
        return ~Q(rating=value)

    def apply(self, user: User, photos: QuerySet[Photo], value: object) -> int:
        assert isinstance(value, int)
        return edits.set_rating(photos, value, user)


class SetPhotosLabel(BulkPhotoMutationView):
    past_tense = {True: "labelled", False: "labelled"}
    select_all_only_changed = True

    def differs(self, user: User, value: object) -> Q:
        return ~Q(**{self.value_field: value})

    def apply(self, user: User, photos: QuerySet[Photo], value: object) -> int:
        assert isinstance(value, str)
        return edits.set_label(photos, self.value_field, value, user)


class SetPhotosColorLabel(SetPhotosLabel):
    serializer_class = SetPhotosColorLabelRequest
    value_field = edits.COLOR_LABEL
    flag_name = "color label"


class SetPhotosPick(SetPhotosLabel):
    serializer_class = SetPhotosPickRequest
    value_field = edits.PICK
    flag_name = "pick"


class SetPhotosHidden(BulkPhotoMutationView):
    serializer_class = SetPhotosHiddenRequest
    value_field = "hidden"
    flag_name = "hidden"
    past_tense = {True: "set hidden", False: "set unhidden"}
    refreshes_tag_counts = True

    def differs(self, user: User, value: object) -> Q:
        return ~Q(hidden=value)

    def new_values(self, user: User, value: object) -> dict[str, object]:
        return {"hidden": value}


class SetPhotosArchived(BulkPhotoMutationView):
    """Archive photos (#545): off the timeline and Memories, nowhere else.

    Unlike hiding, archiving keeps a photo in its albums, tags, things,
    people, places, folders and search, so no count needs a refresh.
    """

    serializer_class = SetPhotosArchivedRequest
    value_field = "archived"
    flag_name = "archived"
    past_tense = {True: "archived", False: "unarchived"}

    def differs(self, user: User, value: object) -> Q:
        return ~Q(archived=value)

    def new_values(self, user: User, value: object) -> dict[str, object]:
        return {"archived": value}


class SetPhotosPublic(BulkPhotoMutationView):
    serializer_class = SetPhotosPublicRequest
    value_field = "val_public"
    flag_name = "public"
    past_tense = {True: "set public", False: "set private"}

    def differs(self, user: User, value: object) -> Q:
        return ~Q(public=value)

    def new_values(self, user: User, value: object) -> dict[str, object]:
        return {"public": value}


class SetPhotosCategory(BulkPhotoMutationView):
    """Mark photos as a photo, a screenshot or a document, or reset them.

    Fixes a wrong automatic category. The categories are exclusive here, and
    the photos are pinned with ``category_source="user"`` so neither a rescan
    nor the Classify Media job overwrites the choice. ``category: "auto"``
    hands the photos back to the detectors: ``category_source`` goes back to
    ``"auto"`` and both flags are recomputed the way Classify Media computes
    them (the lightbox's Undo of a first correction). ``category_source`` is
    never taken from the client.
    """

    serializer_class = SetPhotosCategoryRequest
    value_field = "category"
    flag_name = "category"
    past_tense = {True: "recategorized", False: "recategorized"}
    select_all_only_changed = True
    AUTO = "auto"
    #: (is_screenshot, is_document) for each category.
    CATEGORY_FLAGS = {
        "photo": (False, False),
        "screenshot": (True, False),
        "document": (False, True),
    }

    def new_values(self, user: User, value: object) -> dict[str, object]:
        # The serializer only lets category names through, and new_values is never
        # called for "auto".
        assert isinstance(value, str)
        is_screenshot, is_document = self.CATEGORY_FLAGS[value]
        return {
            "is_screenshot": is_screenshot,
            "is_document": is_document,
            "category_source": CategorySource.USER,
        }

    def check_select_all(self, value: object) -> None:
        # The reset runs the detectors per photo, inside the request: fine for
        # the lightbox's Undo of one photo, not for a whole library.
        if value == self.AUTO:
            raise ValidationError(
                {self.value_field: '"auto" takes image_hashes, not select_all.'}
            )

    def differs(self, user: User, value: object) -> Q:
        if value == self.AUTO:
            # A photo still on automatic already has the detectors' flags.
            return ~Q(category_source=CategorySource.AUTO)
        changes = ~Q(**self.new_values(user, value))
        if value != "photo":
            # A video is never made a screenshot or a document: the lightbox
            # offers it no category, and a select-all "Mark as document" on
            # the timeline would otherwise hide every video for good. "photo"
            # (and "auto") still reach videos, to clear a wrong flag.
            changes &= Q(video=False)
        return changes

    def apply(self, user: User, photos: QuerySet[Photo], value: object) -> int:
        if value != self.AUTO:
            return super().apply(user, photos, value)
        # Per photo, as Classify Media does it: both detectors are DB-only
        # heuristics (no sidecar call, no file read). Without an OCR row the
        # document detector has no evidence, so the photo is not a document.
        from api.directory_watcher.processing_jobs import detect_media_category

        reset: list[Photo] = []
        for photo in photos.select_related("ocr", "main_file", "metadata").iterator():
            is_screenshot, is_document = detect_media_category(photo)
            photo.is_screenshot = is_screenshot
            photo.is_document = bool(is_document)
            photo.category_source = CategorySource.AUTO
            reset.append(photo)
        Photo.objects.bulk_update(
            reset,
            ["is_screenshot", "is_document", "category_source"],
            batch_size=200,
        )
        return len(reset)


def seen_only_as_public(user: User | None, photos: QuerySet[Photo]) -> bool:
    """Whether ``user`` reads ``photos`` only because they are public: not
    their own, not shared with them, not in a library shared with them."""
    if user is None:
        return True
    reached = Photo.objects.owner_q(user) | Q(shared_to=user) | shared_library_q(user)
    return not photos.filter(reached).exists()


class PhotoViewSet(
    # Every verb ModelViewSet gave it; trimming them to what the clients call
    # is a change of its own (#2328 only made them explicit).
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = PhotoSerializer
    pagination_class = DefaultPagination
    filter_backends = (filters.SearchFilter,)
    search_fields = [
        "search_instance__search_captions",
        "search_instance__search_location",
        "faces__person__name",
        "tags__name",
        "exif_timestamp",
        "main_file__path",
    ]

    def get_object(self) -> Photo:
        """
        Override get_object to support lookup by both UUID (pk) and image_hash.
        This provides backward compatibility with existing URLs using image_hash.
        """
        queryset = self.get_queryset()
        lookup_url_kwarg = self.lookup_url_kwarg or self.lookup_field
        lookup_value = self.kwargs.get(lookup_url_kwarg)

        if lookup_value:
            filter_kwargs = _get_photo_filter_kwargs(lookup_value)

            obj = queryset.filter(**filter_kwargs).first()
            if obj is None:
                raise NotFound()

            # May raise a permission denied
            self.check_object_permissions(self.request, obj)
            if self.action == "retrieve":
                return self._with_detail_relations(obj)
            return obj

        return super().get_object()

    @action(
        detail=True,
        methods=["get"],
        name="summary",
        serializer_class=PhotoDetailsSummarySerializer,
    )
    def summary(self, request: Request, pk: str) -> Response:
        # Use Photo.objects instead of get_queryset() to include processing photos
        filter_kwargs = _get_photo_filter_kwargs(pk)
        # Owner, shared to the requester, or public; anything else is a 404.
        queryset = (
            Photo.objects.visible_to(scope_user(request))
            .filter(**filter_kwargs)
            .distinct()
        )

        if not queryset.exists():
            raise NotFound()

        # Serializer expects a queryset (calls .get() internally). A photo
        # read only as a public one shows what its public switches allow.
        context = {
            "request": request,
            "public": seen_only_as_public(scope_user(request), queryset),
        }
        serializer = PhotoDetailsSummarySerializer(
            queryset, many=False, context=context
        )
        return Response(serializer.data)

    @action(
        detail=True,
        methods=["get"],
        name="albums",
        serializer_class=AlbumUserListSerializer,
    )
    def albums(self, request: Request, pk: str) -> Response:
        """Return user albums that contain this photo."""
        filter_kwargs = _get_photo_filter_kwargs(pk)
        user = request.user
        # Only resolve photos the requester may see -- their own, shared to
        # them, public, or shown in one of their own or shared-to-them albums
        # (along a vouched link, #464). An unscoped lookup answered 200 for
        # anyone's hash and 404 for an unknown one, telling strangers which
        # files others have (GHSA-hq2w-x39h-8wmp).
        candidates = Photo.objects.visible_to(user) | photos_seen_through_albums(user)
        photo = candidates.filter(**filter_kwargs).distinct().first()

        if not photo:
            raise NotFound()
        # The albums of the requester's that show the photo.
        showing = seen_links(user).filter(photo=photo).values("albumuser_id")
        albums = with_album_user_list_relations(
            AlbumUser.objects.filter(pk__in=showing)
        )
        serializer = AlbumUserListSerializer(
            albums, many=True, context={"request": request}
        )
        return Response({"results": serializer.data})

    def get_permissions(self) -> list[BasePermission]:
        # Not "list": no client uses it, and anonymously it rendered the full
        # detail serializer (a similarity-sidecar call each) for every public
        # photo of every user, up to 5000 a page.
        permission_classes: list[type[BasePermission]]
        if self.action in ("retrieve", "summary", "albums"):
            permission_classes = [IsPhotoOrAlbumSharedTo]
        else:
            # Writes are the owner's alone, staff included: IsAdminUser has no
            # object check, so it let staff edit or delete any photo they could
            # read (public ones, ones shared to them). IsOwnerOrReadOnly only
            # checks objects, so IsAuthenticated keeps anonymous callers out of
            # create(), which has no object.
            permission_classes = [IsAuthenticated, IsOwnerOrReadOnly]
        return [permission() for permission in permission_classes]

    def get_queryset(self) -> QuerySet[Photo]:
        user = scope_user(self.request)
        # Others see only what the library lists; the owner also opens their
        # own hidden and trashed photos, from the Hidden and Trash pages.
        own = Photo.objects.owned_by(user).filter(
            removed=False, thumbnail__aspect_ratio__isnull=False
        )
        if self.action == "list":
            # Its search runs over file paths, tags, people's names, captions
            # and places: of the requester's own photos only, never of a
            # photo they can merely read.
            return (
                own.select_related("edit")
                .prefetch_related("stacks")
                .order_by("-exif_timestamp")
            )
        # The photos of the albums the requester owns or is a member of
        # (#464) and of the people shared with them (#668); PhotoSerializer
        # redacts them by those rules.
        in_albums = Photo.visible.filter(
            pk__in=photos_seen_indirectly(user).values("pk")
        )
        return (
            (Photo.visible.visible_to(user) | own | in_albums)
            .distinct()
            .prefetch_related("stacks")
            .order_by("-exif_timestamp")
        )

    def _with_detail_relations(self, photo: Photo) -> Photo:
        """*photo* again, with everything PhotoSerializer reads.

        A second query by primary key: joined onto the visibility queryset
        above (an OR of two filters under DISTINCT), the relations took
        Postgres ~70 ms to plan for a 1 ms query. This way the detail costs
        8 queries instead of one per relation (and three per face).
        """
        return (
            Photo.objects.select_related(
                "owner",
                "thumbnail",
                "main_file",
                "caption_instance",
                "search_instance",
                "metadata",
                "ocr",
                "edit",
            )
            .prefetch_related(
                "stacks",
                Prefetch(
                    "faces",
                    # By id: the order the unprefetched relation came back in.
                    queryset=Face.objects.select_related(
                        "person", "cluster_person", "classification_person"
                    ).order_by("id"),
                ),
                "files",
                "main_file__embedded_media",
            )
            .get(pk=photo.pk)
        )

    def retrieve(self, *args: Any, **kwargs: Any) -> Response:
        return super().retrieve(*args, **kwargs)

    def list(self, *args: Any, **kwargs: Any) -> Response:  # pragma: no cover - unused
        return super().list(*args, **kwargs)


class PhotoEditViewSet(
    # Every verb ModelViewSet gave it; trimming them to what the clients call
    # is a change of its own (#2328 only made them explicit).
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = (IsAuthenticated,)
    serializer_class = PhotoEditSerializer
    pagination_class = DefaultPagination

    def get_queryset(self) -> QuerySet[Photo]:
        # Hidden and trashed photos keep an editable date and location.
        return Photo.objects.owned_by(scope_user(self.request)).filter(removed=False)

    def get_object(self) -> Photo:
        """
        Override get_object to support lookup by both UUID (pk) and image_hash.
        """
        queryset = self.get_queryset()
        lookup_url_kwarg = self.lookup_url_kwarg or self.lookup_field
        lookup_value = self.kwargs.get(lookup_url_kwarg)

        if lookup_value:
            filter_kwargs = _get_photo_filter_kwargs(lookup_value)

            obj = queryset.filter(**filter_kwargs).first()
            if obj is None:
                raise NotFound()

            self.check_object_permissions(self.request, obj)
            return obj

        return super().get_object()

    def retrieve(  # pragma: no cover TODO(sickelap): remove unused code
        self, *args: Any, **kwargs: Any
    ) -> Response:
        return super().retrieve(*args, **kwargs)

    def list(  # pragma: no cover TODO(sickelap): remove unused code
        self, *args: Any, **kwargs: Any
    ) -> Response:
        return super().list(*args, **kwargs)


class SetPhotosShared(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(request=SetPhotosSharedRequest, responses=BulkPhotoMutationResponse)
    def post(self, request: Request, format: str | None = None) -> Response:
        from api.photos.selection import build_photo_queryset

        user = request_user(request)
        data = parse_body(request, SetPhotosSharedRequest)
        shared = data["val_shared"]
        recipient = User.objects.filter(pk=data["target_user_id"]).first()
        if recipient is None:
            raise NotFound("No such user")

        if data["select_all"]:
            query_params = data["query"]
            excluded_hashes = data["excluded_hashes"]

            photos_qs = build_photo_queryset(user, query_params)
            if excluded_hashes:
                photos_qs = photos_qs.exclude(image_hash__in=excluded_hashes)

            image_hashes = list(photos_qs.values_list("image_hash", flat=True))
        else:
            image_hashes = data["image_hashes"]

        with transaction.atomic():
            photo_ids = list(
                Photo.objects.owned_by(user)
                .filter(image_hash__in=image_hashes)
                .order_by("pk")
                .select_for_update(no_key=True)
                .values_list("id", flat=True)
            )
            if shared:
                res_count = _share_photos_with(photo_ids, recipient)
            else:
                res_count = _unshare_photos_from(photo_ids, recipient)
        logger.info(
            "%s %s's %s images to user %s",
            "Shared" if shared else "Unshared",
            user.id,
            res_count,
            recipient.id,
        )
        return Response({"status": True, "count": res_count})


def _share_photos_with(photo_ids: list[uuid.UUID], recipient: User) -> int:
    through_model = Photo.shared_to.through
    already_shared = set(
        through_model.objects.filter(
            user_id=recipient.id, photo_id__in=photo_ids
        ).values_list("photo_id", flat=True)
    )
    newly_shared_ids = [pk for pk in photo_ids if pk not in already_shared]
    created = through_model.objects.bulk_create(
        [
            through_model(user_id=recipient.id, photo_id=photo_id)
            for photo_id in newly_shared_ids
        ]
    )
    if newly_shared_ids:
        Photo.objects.filter(id__in=newly_shared_ids).update(
            last_modified=timezone.now()
        )
        DeletionLog.objects.owned_by(recipient).filter(
            entity=DeletionLog.ENTITY_PHOTO,
            entity_id__in=[str(i) for i in newly_shared_ids],
        ).delete()
    return len(created)


def _unshare_photos_from(photo_ids: list[uuid.UUID], recipient: User) -> int:
    count, _ = Photo.shared_to.through.objects.filter(
        user_id=recipient.id, photo_id__in=photo_ids
    ).delete()
    if photo_ids:
        Photo.objects.filter(id__in=photo_ids).update(last_modified=timezone.now())
        DeletionLog.objects.bulk_create(
            [
                DeletionLog(
                    entity=DeletionLog.ENTITY_PHOTO,
                    entity_id=str(photo_id),
                    owner=recipient,
                )
                for photo_id in photo_ids
            ]
        )
    return count


class GeneratePhotoCaption(APIView):
    # Ownership is the owned_by() lookup below; IsOwnerOrReadOnly listed here
    # never ran (it only has has_object_permission, and nothing calls
    # check_object_permissions), so anonymous callers reached the body.
    permission_classes = (IsAuthenticated,)

    @extend_schema(request=PhotoCaptionRequest, responses=StatusResponse)
    def post(self, request: Request, format: str | None = None) -> Response:
        # With "None" picked the captioner is never downloaded (#2218): asking
        # for it below would start a download that skips it, answering
        # model_downloading forever.
        if not feature_enabled("IMAGE_CAPTIONING") or not captioning_model_selected():
            raise PermissionDenied("Image captioning is disabled")

        image_hash = parse_body(request, PhotoCaptionRequest)["image_hash"]

        photo = (
            Photo.objects.owned_by(request_user(request))
            .filter(image_hash=image_hash)
            .first()
        )
        if photo is None:
            raise NotFound("photo not found")

        if not captioning_model_exists():
            # The captioner is fetched with the other models, but a fresh
            # install (or a model switch) can be asked for a caption before
            # the download ran. Start it and tell the client to try again.
            ask_for_captioning_model()
            start_model_download(request_user(request))
            raise ServiceUnavailable(
                "The captioning model is being downloaded. Try again in a few minutes.",
                code="model_downloading",
                retry_after=CAPTION_MODEL_RETRY_AFTER_SECONDS,
            )

        caption_instance, created = PhotoCaption.objects.get_or_create(photo=photo)
        res = captioning.generate_photo_caption(caption_instance)

        if not res:
            raise APIException(
                "Failed to generate caption. Check service logs for details.",
                code="caption_failed",
            )
        return Response({"status": True})


class SavePhotoCaption(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(request=SavePhotoCaptionRequest, responses=StatusResponse)
    def post(self, request: Request, format: str | None = None) -> Response:
        data = parse_body(request, SavePhotoCaptionRequest)
        image_hash = data["image_hash"]
        caption = data["caption"]

        photo = (
            Photo.objects.owned_by(request_user(request))
            .filter(image_hash=image_hash)
            .first()
        )
        if photo is None:
            raise NotFound("photo not found")

        edits.set_caption(photo, caption, request_user(request))
        return Response({"status": True})


TRASH_CHANGED = "The trash changed since you selected; nothing was deleted."


class DeletePhotos(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=PurgePhotosRequest,
        responses={
            200: DeletePhotosResponse,
            409: OpenApiResponse(
                description="selection_changed: with select_all, the query no longer "
                "matches expected_count photos or other photos than expected_digest "
                "(trashed at or before trashed_before); the entry's count, "
                "snapshot_at and snapshot_digest are the current ones"
            ),
        },
    )
    def delete(self, request: Request) -> Response:
        from api.photos.selection import build_photo_queryset

        user = request_user(request)
        data = parse_body(request, PurgePhotosRequest)

        if data["select_all"]:
            query_params = data["query"]
            excluded_hashes = data["excluded_hashes"]

            # For delete, we need to ensure photos are in trashcan
            # Override query to filter for trashcan photos only
            query_params["in_trashcan"] = True

            photos_qs = build_photo_queryset(user, query_params).filter(listed_q())
            left_out = set(excluded_hashes)

            trashed_before = data.get("trashed_before")
            bounded = photos_qs
            if trashed_before is not None:
                bounded = trashed_by(photos_qs, trashed_before)
            rows = list(bounded.values_list("pk", "image_hash"))
            selected = [pk for pk, image_hash in rows if image_hash not in left_out]
            expected = data.get("expected_count")
            expected_digest = data.get("expected_digest")
            if (expected is not None and len(selected) != expected) or (
                expected_digest is not None
                and digest_of(pk for pk, _ in rows) != expected_digest
            ):
                with one_read():
                    now = snapshot_of(photos_qs, left_out)
                raise SelectionChanged(
                    TRASH_CHANGED, now.count, now.at_text, now.digest
                )
            removal = remove_photos(
                Photo.objects.filter(pk__in=selected), trashed_before=trashed_before
            )

            logger.info(
                "%s photos were permanently deleted via select_all for user %s.",
                removal.removed,
                user.id,
            )

            return Response(
                {
                    "status": True,
                    "count": removal.removed,
                    "failed_count": len(removal.failed),
                    "drive_away_count": len(removal.drive_away),
                    "unrecognised_count": len(removal.unrecognised),
                }
            )

        # Individual hashes. Only the requester's trashed photos are eligible;
        # a hash that is someone else's, not in the trash, or unknown is
        # reported as not deleted, all alike. image_hash is not unique, so
        # every matching row of the requester's is deleted.
        # A key is a photo's image_hash, or its id (PhotoKeys).
        keys = PhotoKeys(data["image_hashes"])
        image_hashes = keys.keys
        photos = list(Photo.objects.owned_by(user).filter(keys.q(), in_trashcan=True))
        found = {keys.key_of(photo.pk, photo.image_hash) for photo in photos}
        removal = remove_photos(photos)
        failed = {
            keys.key_of(photo.pk, photo.image_hash)
            for photo in [
                *removal.failed,
                *removal.skipped,
                *removal.drive_away,
                *removal.unrecognised,
            ]
        }
        deleted = [h for h in image_hashes if h in found and h not in failed]
        not_deleted = [h for h in image_hashes if h not in found or h in failed]

        return Response(
            {
                "status": True,
                "results": deleted,
                "not_deleted": not_deleted,
                "deleted": deleted,
                "drive_away_count": len(removal.drive_away),
                "unrecognised_count": len(removal.unrecognised),
            }
        )


class FileVariantDownloadView(APIView):
    """
    Download a specific file variant for a photo.

    Supports downloading RAW, JPEG, video (Live Photo), or other variants
    associated with a Photo entity (PhotoPrism-like file variant model).
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "file_hash",
                OpenApiTypes.STR,
                description="Hash of the specific file variant to download",
            ),
        ],
        responses={
            (200, "*/*"): OpenApiResponse(
                OpenApiTypes.BINARY,
                description="The file, as an attachment, with its own content type",
            )
        },
    )
    def get(
        self, request: Request, image_hash: str, file_hash: str
    ) -> Response | FileResponse:
        """Download a specific file variant by hash."""
        photo = _get_owned_photo(image_hash, request_user(request))
        if not photo:
            raise NotFound("Photo not found")

        file_variant = photo.files.filter(hash=file_hash).first()
        if not file_variant:
            raise NotFound("File variant not found")

        if not os.path.exists(file_variant.path):
            raise NotFound("File not found on disk")

        try:
            response = FileResponse(
                open(file_variant.path, "rb"),
                as_attachment=True,
                filename=os.path.basename(file_variant.path),
            )
        except (FileNotFoundError, PermissionError) as e:
            logger.error("Error serving file %s: %s", file_variant.path, e)
            raise APIException("Could not read file") from e

        response["Content-Type"] = _detect_content_type(file_variant.path)
        return response


def _main_file_of_another_photo() -> Conflict:
    return Conflict(
        "This file is the main file of another photo",
        code="main_file_of_another_photo",
    )


class SetMainFileView(APIView):
    """
    Set the main (primary) file for a photo.

    Changes which file variant is used as the main display file for the photo.
    Useful when a photo has multiple variants (RAW, JPEG, etc.).
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=SetMainFileRequest,
        responses={
            200: SetMainFileResponse,
            409: OpenApiResponse(
                description="main_file_of_another_photo: the file is the main file"
                " of another of your photos"
            ),
        },
    )
    def post(self, request: Request, image_hash: str) -> Response:
        """Set the main file for a photo."""
        file_hash = parse_body(request, SetMainFileRequest)["file_hash"]

        photo = _get_owned_photo(image_hash, request_user(request))
        if not photo:
            raise NotFound("Photo not found")

        # Find the requested file variant
        file_variant = photo.files.filter(hash=file_hash).first()
        if not file_variant:
            raise NotFound("File variant not found in this photo")
        if not free_for_main(photo, photo.files.filter(pk=file_variant.pk)).exists():
            raise _main_file_of_another_photo()

        photo.main_file = file_variant
        try:
            with transaction.atomic():
                photo.save(update_fields=["main_file", "last_modified"])
        except IntegrityError as error:
            raise _main_file_of_another_photo() from error

        logger.info("Set main file for photo %s to %s", image_hash, file_hash)

        return Response(
            {
                "status": "updated",
                "main_file_hash": file_hash,
            }
        )


class SaveMetadataView(APIView):
    """ "Write metadata to files" (#2287): the edits already in the library, as a job.

    "Write edits to files" writes the edits made after it was turned on; this
    writes what the requester's photos already carry (``library_write``).
    Both verbs follow the requester's saved setting; POST is a 400 while it is
    Off, and a 409 while the job runs.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses=WriteMetadataPreviewSerializer)
    def get(self, request: Request, format: str | None = None) -> Response:
        """What the job would write now: per type and in total."""
        user = request_user(request)
        types = types_written_for(user)
        use_sidecar = write_target(user)
        target = None if use_sidecar is None else WRITE_TARGET_NAMES[use_sidecar]
        counts = count_photos_to_write(user, types)
        return Response(
            {
                "target": target,
                "counts": [
                    {"type": name, "photos": photos} for name, photos in counts.items()
                ],
                "total": photos_to_write(user, types).count() if types else 0,
            }
        )

    @extend_schema(
        request=SaveMetadataRequest, responses={202: WriteMetadataStartedSerializer}
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        """Queue the job that writes ``types`` of the requester's photos."""
        user = request_user(request)
        requested = parse_body(request, SaveMetadataRequest).get("types")
        allowed = types_written_for(user)
        if not allowed:
            raise ValidationError(
                "Write edits to files is Off: choose 'Save to sidecar' "
                "or 'Save to media file' in the settings first.",
                code="write_edits_off",
            )
        types = allowed if requested is None else _ordered_types(requested)
        if FACE_TAGS in types and FACE_TAGS not in allowed:
            raise ValidationError(
                {
                    "types": "Face tags are only written with 'Write face tags "
                    "to image files' on."
                },
                code="face_tags_off",
            )
        [job] = enqueue_for_request(
            user,
            [
                JobStep(
                    LongRunningJob.JOB_WRITE_METADATA,
                    write_library_metadata,
                    (user, types),
                )
            ],
            "writing metadata to files",
        )
        return Response(
            {"job_id": job.job_id, "types": types}, status=status.HTTP_202_ACCEPTED
        )


#: ``use_sidecar`` as the preview names it.
WRITE_TARGET_NAMES = {True: "sidecar", False: "media_file"}


def _ordered_types(requested: list[str]) -> list[str]:
    """``requested``, once each, in the order the job writes them."""
    return [name for name in WRITE_TYPES if name in requested]


def _get_rotatable_photo(image_hash: str, user: User) -> Photo:
    """The photo that may be rotated; 404 when unknown, 400 for a video."""
    # first(), as in _get_owned_photo: byte-identical files can give one user
    # two photos with the same hash, and get() turned that into a 500.
    photo = (
        Photo.objects.owned_by(user)
        .select_related("thumbnail", "main_file", "owner")
        .filter(image_hash=image_hash)
        .first()
    )
    if photo is None:
        raise NotFound("photo not found")

    if photo.video:
        raise ValidationError("rotation is not supported for videos")

    return photo


class RotatePhotoView(APIView):
    """Non-destructive photo rotation.

    Applies a counter-clockwise rotation (and optional horizontal flip) to a photo by
    updating the ``local_orientation`` field and regenerating thumbnails.
    The original file is never modified unless the user has opted into
    ``save_metadata_to_disk``: then the orientation is also written to the
    XMP sidecar, or into a JPEG, PNG, TIFF or WebP original (never into HEIC,
    AVIF or RAW).

    **Request body (JSON)**::

        {
            "image_hash": "<md5-hash>",   // required
            "angle": 90,                  // degrees CCW, must be multiple of 90
            "flip_horizontal": false      // optional, default false
        }

    A positive ``angle`` turns the photo counter-clockwise as LibrePhotos shows
    it, a negative one clockwise: ``90`` turns it left, ``-90`` turns it right
    (the web app's clockwise button sends ``-90``). Each call composes on top of
    the photo's current rotation (#2595).

    **Response**::

        {
            "status": true,
            "image_hash": "<md5-hash>",
            "local_orientation": 6,          // new orientation code (1–8), see below
            "last_modified": "2024-01-01T00:00:00Z",  // for client cache-busting
            "write_error": null  // why the file or sidecar was not written
        }

    ``local_orientation`` numbers the turn like EXIF Orientation, but 6 and 8
    render swapped: 6 is a quarter turn counter-clockwise, 8 clockwise.
    Treat it as opaque; the thumbnails already show it.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=RotatePhotoRequest,
        responses={
            200: RotatePhotoResponse,
            409: OpenApiResponse(
                description="edit_moved_on: the photo's edit was saved again"
                " every time the rotation tried to store it; turn_moved_on:"
                " from_turn_state is no longer the photo's turn_state, nothing"
                " was turned, and the entry carries the current turn_state and"
                " local_orientation"
            ),
        },
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        data = parse_body(request, RotatePhotoRequest)
        image_hash = data["image_hash"]
        flip_horizontal = data["flip_horizontal"]
        angle = data["angle"]
        photo = _get_rotatable_photo(image_hash, request_user(request))

        try:
            write_error = rotate_photo(
                photo,
                angle=angle,
                flip_horizontal=flip_horizontal,
                from_turn=data["from_turn_state"],
            )
        except TurnMovedOnError as error:
            photo.refresh_from_db(fields=["local_orientation"])
            raise TurnMovedOn(
                "The photo was turned or edited elsewhere since it was loaded; "
                "it was not turned again",
                current_turn(photo)["turn_state"],
                photo.local_orientation,
            ) from error
        except EditMovedOnError as error:
            raise Conflict(
                "The photo's edit kept changing while it was rotated; try again",
                code="edit_moved_on",
            ) from error
        except Exception as error:
            logger.exception("Failed to rotate photo %s", image_hash)
            raise APIException("failed to rotate photo") from error

        # Refresh from DB to get updated last_modified
        photo.refresh_from_db(fields=["local_orientation", "last_modified"])

        return Response(
            {
                "status": True,
                "image_hash": photo.image_hash,
                "local_orientation": photo.local_orientation,
                **current_turn(photo),
                "last_modified": photo.last_modified.isoformat(),
                # The rotation is saved; it did not reach the file (#2294).
                "write_error": write_error,
            }
        )
