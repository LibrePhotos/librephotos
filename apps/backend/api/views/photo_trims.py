from __future__ import annotations

import uuid

from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.drf.exceptions import EditMovedOn
from api.drf.params import parse_body
from api.editing import trims
from api.editing.renditions import EditMovedOnError, FileMissingError
from api.models import Photo, PhotoEdit
from api.serializers.photo_trims import (
    PhotoTrimState,
    PhotoTrimStateSerializer,
    PhotoTrimUpdateRequest,
)
from api.views.missing_file import missing_file
from api.views.photo_edits import owned_photo

NOT_A_VIDEO = "Only videos are trimmed."
INVALID_TRIM = (
    "The trim must lie inside the video, last at least 0.1 s and leave something out."
)
TRIMMED_ELSEWHERE = "The video's trim was saved somewhere else since you opened it."


def _state(photo: Photo) -> Response:
    edit = PhotoEdit.objects.filter(pk=photo.pk).first() or PhotoEdit(photo=photo)
    data: PhotoTrimState = {
        "photo_id": photo.pk,
        "start": edit.trim_start if edit.trimmed else None,
        "end": edit.trim_end if edit.trimmed else None,
        "exact": edit.trim_exact if edit.trimmed else False,
        "duration": trims.duration_of(photo) if photo.video else None,
        "version": edit.version,
        "rendition": edit.rendition,
        "updated_at": edit.updated_at,
    }
    return Response(PhotoTrimStateSerializer(data).data)


def _stored_version(photo: Photo) -> int:
    edit = PhotoEdit.objects.filter(pk=photo.pk).only("version").first()
    return edit.version if edit is not None else 0


class PhotoTrimView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="photo_trim_retrieve",
        description=(
            "The video's trim; a video never trimmed answers start and end null. "
            "Owner only (404 otherwise)."
        ),
        responses={200: PhotoTrimStateSerializer},
    )
    def get(self, request: Request, photo_id: uuid.UUID) -> Response:
        return _state(owned_photo(request, photo_id))

    @extend_schema(
        operation_id="photo_trim_update",
        description=(
            "Save the video's trim and queue the cut (rendition pending). 400 "
            "not_a_video for a photo, invalid_trim for a trim outside the video, "
            "shorter than 0.1 s or of the whole video; 404 file_missing, "
            "drive_not_connected or another_drive; 409 edit_moved_on when "
            "base_version is not the stored version."
        ),
        request=PhotoTrimUpdateRequest,
        responses={
            200: PhotoTrimStateSerializer,
            409: OpenApiResponse(
                description="edit_moved_on: the trim was saved again since the "
                "version the client opened; the entry's version is the stored one"
            ),
        },
    )
    def put(self, request: Request, photo_id: uuid.UUID) -> Response:
        photo = owned_photo(request, photo_id)
        data = parse_body(request, PhotoTrimUpdateRequest)
        try:
            trims.save_trim(
                photo,
                data["start"],
                data["end"],
                data["exact"],
                data.get("base_version"),
            )
        except trims.NotAVideoError as error:
            raise ValidationError(NOT_A_VIDEO, code="not_a_video") from error
        except FileMissingError as error:
            raise missing_file(photo) from error
        except trims.InvalidTrimError as error:
            raise ValidationError(INVALID_TRIM, code="invalid_trim") from error
        except EditMovedOnError as error:
            raise EditMovedOn(TRIMMED_ELSEWHERE, _stored_version(photo)) from error
        return _state(photo)

    @extend_schema(
        operation_id="photo_trim_destroy",
        description=(
            "Revert the video to its original: no trim, a new version, the cut "
            "files removed and the thumbnails made from the original again."
        ),
        responses={204: None},
    )
    def delete(self, request: Request, photo_id: uuid.UUID) -> Response:
        trims.reset_trim(owned_photo(request, photo_id))
        return Response(status=status.HTTP_204_NO_CONTENT)
