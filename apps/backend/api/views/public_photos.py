import uuid
from typing import Any

from django.db import transaction
from django.db.models import QuerySet
from django.http import HttpResponse, HttpResponseBase
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.drf.exceptions import Gone, LinkClosed
from api.drf.params import parse_body
from api.drf.request_user import request_user
from api.models import Photo
from api.models.photo_share import PhotoShare
from api.models.user import User
from api.serializers.photos import PublicPhotoDetailSerializer, SetPhotoShareRequest
from api.serializers.public_share import (
    HASH_DERIVED_FIELDS,
    PhotoShareListSerializer,
    SetPhotoShareResponseSerializer,
    SharedPhotoResponseSerializer,
)
from api.sharing.grants import public_grant
from api.video import playback
from api.views.media import (
    MEDIA_FILE_RESPONSES,
    MediaServingView,
    public_copies_allowed,
)

# What an anonymous holder of a photo link gets to see: the big thumbnail,
# plus the video file because a <video> needs something it can play: its
# copy without metadata unless every public switch of the owner is on, as on
# a public album. Never the original of a still, never face crops, never a
# URL derived from the content hash.
SHARED_MEDIA_KINDS = ("thumbnail", "video")


def shared_photo_media_url(slug: str, kind: str) -> str:
    return f"/api/public/photo/{slug}/media/{kind}/"


def _shown_photo_shares(slug: str) -> QuerySet[PhotoShare]:
    return PhotoShare.objects.filter(
        slug=slug,
        photo__hidden=False,
        photo__in_trashcan=False,
        photo__removed=False,
    )


def active_photo_share(slug: str | None) -> PhotoShare | None:
    """The live share for ``slug``, or None.

    A share stops resolving as soon as it is revoked or rotated (the slug is
    gone), and while its photo is hidden, in the trash or removed.
    """
    if not slug:
        return None
    return (
        _shown_photo_shares(slug)
        .filter(PhotoShare.active_q())
        .select_related("photo", "photo__owner")
        .first()
    )


def photo_share_expired(slug: str) -> bool:
    return (
        _shown_photo_shares(slug)
        .filter(enabled=True, expires_at__lt=timezone.now())
        .exists()
    )


def _owned_photo(user: User, photo_id: str) -> Photo | None:
    """Resolve ``photo_id`` (a Photo UUID or an image_hash) among ``user``'s photos.

    An image_hash is an md5 plus the owner's id, so it is not a UUID and must
    not be fed to the primary-key lookup (that raises a ValidationError).
    """
    photos = Photo.objects.owned_by(user)
    try:
        pk = uuid.UUID(photo_id)
    except ValueError:
        pk = None
    if pk is not None:
        photo = photos.filter(pk=pk).first()
        if photo is not None:
            return photo
    return photos.filter(image_hash=photo_id).first()


def _share_payload(share: PhotoShare | None) -> dict[str, object]:
    if share is None or not (share.enabled and share.slug):
        return {"enabled": False, "slug": None, "url": None, "expires_at": None}
    return {
        "enabled": True,
        "slug": share.slug,
        "url": f"/public/p/{share.slug}",
        "expires_at": share.expires_at,
        "created_at": share.created_at,
    }


class SetPhotoShare(APIView):
    """Create, rotate or disable the public share for one photo.

    ``action``: ``enable`` (create one, or return the existing link),
    ``rotate`` (mint a new slug, killing the old link) or ``disable``
    (revoke; the slug is dropped so the next enable mints a fresh one).

    Sharing a photo this way does not touch ``Photo.public``.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=SetPhotoShareRequest, responses=SetPhotoShareResponseSerializer
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        data = parse_body(request, SetPhotoShareRequest)
        photo_id = data["photo_id"]
        action = data["action"]

        # Someone else's photo is reported exactly like a missing one, so the
        # endpoint cannot be used to probe which hashes exist.
        photo = _owned_photo(request_user(request), photo_id)
        if photo is None:
            raise NotFound("No such photo")

        with transaction.atomic():
            still_owned = list(
                Photo.objects.owned_by(request_user(request))
                .select_for_update(no_key=True)
                .filter(pk=photo.pk)
                .values_list("pk")
            )
            if not still_owned:
                raise NotFound("No such photo")
            share = _changed_share(photo, action, data)
        return Response({"status": True, "share": _share_payload(share)})


def _changed_share(
    photo: Photo, action: str, data: dict[str, Any]
) -> PhotoShare | None:
    if data["only_if_open"] and action != "disable":
        open_share = PhotoShare.objects.filter(
            photo=photo, enabled=True, slug__isnull=False
        )
        if not open_share.exists():
            raise LinkClosed()
    if action == "disable":
        share = PhotoShare.objects.filter(photo=photo).first()
        if share is not None:
            share.enabled = False
            share.slug = None
            share.expires_at = None
            share.save()
        return share
    share, _ = PhotoShare.objects.get_or_create(photo=photo)
    if action == "rotate":
        share.rotate()
    else:
        share.enabled = True
    if "expires_at" in data:
        share.expires_at = data["expires_at"]
    share.save()
    return share


class PhotoShareList(APIView):
    """List the caller's active photo shares, newest first."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses=PhotoShareListSerializer)
    def get(self, request: Request, format: str | None = None) -> Response:
        shares = (
            PhotoShare.objects.filter(
                photo__in=Photo.objects.owned_by(request_user(request)),
                enabled=True,
                slug__isnull=False,
            )
            .select_related("photo")
            .order_by("-created_at")
        )
        results = []
        for share in shares:
            payload = _share_payload(share)
            payload["photo_id"] = str(share.photo_id)
            payload["image_hash"] = share.photo.image_hash
            payload["video"] = share.photo.video
            results.append(payload)
        return Response({"results": results})


class PublicPhotoBySlug(APIView):
    """Serve a photo's metadata to anonymous visitors holding a share slug."""

    permission_classes = [AllowAny]

    @extend_schema(
        parameters=[OpenApiParameter("slug", OpenApiTypes.STR)],
        description=(
            "Returns a publicly shared photo by share slug if active; 410 with "
            "code link_expired once the link's expiry has passed"
        ),
        responses=SharedPhotoResponseSerializer,
    )
    def get(self, request: Request, slug: str) -> Response:
        share = active_photo_share(slug)
        if share is None and photo_share_expired(slug):
            raise Gone("This link has expired.", code="link_expired")
        if share is None:
            raise NotFound()
        assert share.slug is not None  # active_photo_share matched on this slug

        photo = share.photo
        sharing_settings = share.get_effective_sharing_settings()
        data = dict(
            PublicPhotoDetailSerializer(
                photo,
                context={"request": request, "sharing_settings": sharing_settings},
            ).data
        )
        for field in HASH_DERIVED_FIELDS:
            data.pop(field, None)
        # Names follow the owner's share_faces setting; face crops are not
        # part of a photo link.
        data["people"] = [{"name": person["name"]} for person in data["people"]]
        data["thumbnail_url"] = shared_photo_media_url(share.slug, "thumbnail")
        data["video_url"] = (
            shared_photo_media_url(share.slug, "video") if photo.video else None
        )
        # Lets the page ask canPlayType up front: Chrome without an HEVC
        # decoder plays the sound over a black picture and reports no error.
        data["video_playback_type"] = playback.playback_type(photo)
        return Response({"results": data, "sharing_settings": sharing_settings})


class PublicPhotoMediaBySlug(MediaServingView):
    """Media for a shared photo, addressed by the share's slug.

    The grant lives in the URL, not in the photo: replacing or revoking the
    link, or hiding/trashing the photo, stops these URLs at once, while the
    photo's hash-addressed /media/ URLs keep requiring a login.
    """

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "kind",
                OpenApiTypes.STR,
                OpenApiParameter.PATH,
                description="thumbnail (the big one), or video for a video",
            ),
        ],
        responses=MEDIA_FILE_RESPONSES,
    )
    def get(
        self, request: Request, slug: str, kind: str, format: str | None = None
    ) -> HttpResponseBase:
        share = active_photo_share(slug)
        if share is None or kind not in SHARED_MEDIA_KINDS:
            return HttpResponse(status=status.HTTP_404_NOT_FOUND)

        photo = share.photo
        use_proxy = self._should_use_proxy()
        if kind == "thumbnail":
            response = self._generate_response(
                photo, "thumbnails_big", photo.image_hash, False, use_proxy
            )
        elif photo.video:
            grant = public_grant(share.get_effective_sharing_settings())
            response = self._library_original(
                photo, grant, use_proxy, False, public_copies_allowed
            )
        else:
            return HttpResponse(status=status.HTTP_404_NOT_FOUND)

        # Browsers may keep a copy but must ask again before reusing it, so a
        # revoked link does not live on in their caches.
        response["Cache-Control"] = "private, no-cache"
        return response
