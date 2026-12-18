from __future__ import annotations

import uuid
from typing import Final

from django.http import HttpResponse
from django.http.response import HttpResponseBase
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.exceptions import NotFound
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.drf.exceptions import PhotoBookMovedOn
from api.drf.params import parse_body
from api.drf.request_user import request_user
from api.models.photo import Photo
from api.models.photo_book import PhotoBook
from api.photo_books import pictures, store
from api.photo_books.document import DocumentError
from api.photo_books.photos import file_on_disk, owned_photos, shown_edit
from api.serializers import photo_book_answers
from api.serializers.photo_books import (
    PhotoBookCreateRequest,
    PhotoBookDuplicateRequest,
    PhotoBookPhotosRequest,
    PhotoBookPhotosResponse,
    PhotoBookSerializer,
    PhotoBookSummarySerializer,
    PhotoBookUpdateRequest,
)
from api.views.media import MediaServingView

MOVED_ON: Final = "The photo book was saved somewhere else since you opened it."
NO_PICTURE: Final = "The photo has no picture to print."
PRIVATE: Final = "private, no-cache"


def _invalid(error: DocumentError) -> serializers.ValidationError:
    return serializers.ValidationError({error.field: [error.message]}, code=error.code)


def _book(request: Request, book_id: uuid.UUID) -> PhotoBook:
    return get_object_or_404(
        PhotoBook.objects.owned_by(request_user(request)), pk=book_id
    )


def _detail(request: Request, book: PhotoBook) -> dict[str, object]:
    return PhotoBookSerializer(
        photo_book_answers.detail(request_user(request), book)
    ).data


class PhotoBooksView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="photo_book_list",
        description=(
            "The user's photo books, last changed first, each with its first page "
            "and that page's photos."
        ),
        responses={200: PhotoBookSummarySerializer(many=True)},
    )
    def get(self, request: Request) -> Response:
        user = request_user(request)
        books = list(PhotoBook.objects.owned_by(user))
        summaries = photo_book_answers.summaries(user, books)
        return Response([PhotoBookSummarySerializer(entry).data for entry in summaries])

    @extend_schema(
        operation_id="photo_book_create",
        description=(
            "Make a photo book. 400 invalid_document or too_large naming the field, "
            "unknown_photo for a photo id that is not one of the user's photos or is "
            "a video."
        ),
        request=PhotoBookCreateRequest,
        responses={201: PhotoBookSerializer},
    )
    def post(self, request: Request) -> Response:
        data = parse_body(request, PhotoBookCreateRequest)
        try:
            book = store.create_book(
                request_user(request), data["title"], data["document"]
            )
        except DocumentError as error:
            raise _invalid(error) from error
        return Response(_detail(request, book), status=status.HTTP_201_CREATED)


class PhotoBookView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="photo_book_retrieve",
        description="The photo book with its document and every photo it uses.",
        responses={200: PhotoBookSerializer},
    )
    def get(self, request: Request, book_id: uuid.UUID) -> Response:
        return Response(_detail(request, _book(request, book_id)))

    @extend_schema(
        operation_id="photo_book_update",
        description=(
            "Save the title and the document. 400 invalid_document, unknown_photo "
            "or too_large naming the field; 409 photo_book_moved_on, with the "
            "stored version, when base_version is not the stored version."
        ),
        request=PhotoBookUpdateRequest,
        responses={
            200: PhotoBookSerializer,
            409: OpenApiResponse(
                description="photo_book_moved_on: the stored version is another one"
            ),
        },
    )
    def put(self, request: Request, book_id: uuid.UUID) -> Response:
        book = _book(request, book_id)
        data = parse_body(request, PhotoBookUpdateRequest)
        try:
            saved = store.save_book(
                book.pk,
                request_user(request),
                data["title"],
                data["document"],
                data["base_version"],
            )
        except DocumentError as error:
            raise _invalid(error) from error
        except store.PhotoBookMovedOnError as error:
            raise PhotoBookMovedOn(MOVED_ON, error.version) from error
        return Response(_detail(request, saved))

    @extend_schema(
        operation_id="photo_book_destroy",
        description="Delete the photo book; its photos stay in the library.",
        responses={204: None},
    )
    def delete(self, request: Request, book_id: uuid.UUID) -> Response:
        book = _book(request, book_id)
        store.delete_book(book.pk, request_user(request))
        return Response(status=status.HTTP_204_NO_CONTENT)


class PhotoBookDuplicateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="photo_book_duplicate",
        description="Copy the photo book, titled title or as the book is.",
        request=PhotoBookDuplicateRequest,
        responses={201: PhotoBookSerializer},
    )
    def post(self, request: Request, book_id: uuid.UUID) -> Response:
        book = _book(request, book_id)
        data = parse_body(request, PhotoBookDuplicateRequest)
        copy = store.duplicate_book(book.pk, request_user(request), data.get("title"))
        return Response(_detail(request, copy), status=status.HTTP_201_CREATED)


class PhotoBookPhotosView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="photo_book_photos",
        description=(
            "What a photo book needs to know about these photos: the user's own "
            "photos only, videos and other ids left out."
        ),
        request=PhotoBookPhotosRequest,
        responses={200: PhotoBookPhotosResponse},
    )
    def post(self, request: Request) -> Response:
        data = parse_body(request, PhotoBookPhotosRequest)
        photo_ids = [str(photo_id) for photo_id in data["photo_ids"]]
        photos = photo_book_answers.photo_map(request_user(request), photo_ids)
        return Response(PhotoBookPhotosResponse({"photos": photos}).data)


class PhotoBookPictureView(MediaServingView):
    def get_permissions(self) -> list[BasePermission]:
        return [IsAuthenticated()]

    def _photo(self, request: Request, photo_id: uuid.UUID) -> Photo:
        photos = owned_photos(request_user(request), [str(photo_id)])
        photo = get_object_or_404(photos, pk=photo_id)
        if photo.video:
            raise NotFound(NO_PICTURE, code="no_picture")
        return photo

    def _asks_for_original(self, photo: Photo) -> bool:
        return False

    def _picture(self, photo: Photo) -> HttpResponseBase:
        path = file_on_disk(photo)
        if shown_edit(photo) is not None or (
            path is not None and pictures.is_drawable(path, photo.local_orientation)
        ):
            return self._generate_response_original(
                photo, self._should_use_proxy(), transcode_videos=False
            )
        if path is None:
            raise NotFound(NO_PICTURE, code="no_picture")
        try:
            jpeg = pictures.full_size_jpeg(path, photo.local_orientation)
        except pictures.UnreadablePictureError as error:
            raise NotFound(NO_PICTURE, code="no_picture") from error
        return HttpResponse(jpeg, content_type=pictures.JPEG_TYPE)

    @extend_schema(
        operation_id="photo_book_picture",
        description=(
            "The photo as every browser draws it, at full size and upright, for the "
            "PDF: the edited picture of an edited photo, the original when it is a "
            "JPEG, PNG or WebP the user has not turned, else a JPEG made from the "
            "original (at most 8000 px on the long edge). Owner only; 404 no_picture for a video or a missing file."
        ),
        responses={
            (200, "image/*"): OpenApiResponse(
                OpenApiTypes.BINARY, description="The picture"
            ),
            (206, "image/*"): OpenApiResponse(
                OpenApiTypes.BINARY,
                description="The byte range a Range header asked for",
            ),
        },
    )
    def get(self, request: Request, photo_id: uuid.UUID) -> HttpResponseBase:
        response = self._picture(self._photo(request, photo_id))
        response["Cache-Control"] = PRIVATE
        return response
