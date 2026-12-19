from __future__ import annotations

import os
import tempfile
import uuid
from dataclasses import asdict
from typing import Final

from django.conf import settings
from django.core.files.uploadedfile import UploadedFile
from django.http import HttpResponse
from django.http.response import HttpResponseBase
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.exceptions import NotFound
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.authentication import (
    JWTCookieAuthentication,
    ThrottledBasicAuthentication,
)
from api.drf.exceptions import ClipsMissing, ExportRunning, MovieMovedOn
from api.drf.params import parse_body
from api.drf.request_user import request_user
from api.models.movie import Movie
from api.movies import exports, files, music, store
from api.movies.document import DocumentError
from api.serializers import movie_answers
from api.serializers.movies import (
    MovieCreateRequest,
    MovieDuplicateRequest,
    MovieExportRequest,
    MovieExportSerializer,
    MovieMediaRequest,
    MovieMediaResponse,
    MovieMusicRequest,
    MovieSerializer,
    MovieSummarySerializer,
    MovieUpdateRequest,
)
from api.serving.http_range import file_size, ranged_response

MOVED_ON: Final = "The movie was saved somewhere else since you opened it."
NOT_AUDIO: Final = "The file is not a sound file LibrePhotos can read."
CONVERT_TIMEOUT: Final = "Converting the file took too long. Try a shorter one."
MUSIC_TYPE: Final = "audio/mp4"


def _invalid(error: DocumentError) -> serializers.ValidationError:
    return serializers.ValidationError({error.field: [error.message]}, code=error.code)


def _movie(request: Request, movie_id: uuid.UUID) -> Movie:
    movies = Movie.objects.owned_by(request_user(request)).select_related(
        "export_photo"
    )
    return get_object_or_404(movies, pk=movie_id)


def _detail(request: Request, movie_id: uuid.UUID) -> dict[str, object]:
    return MovieSerializer(
        movie_answers.detail(request_user(request), _movie(request, movie_id))
    ).data


class MoviesView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="movie_list",
        description="The user's movies, last changed first.",
        responses={200: MovieSummarySerializer(many=True)},
    )
    def get(self, request: Request) -> Response:
        user = request_user(request)
        movies = list(Movie.objects.owned_by(user).select_related("export_photo"))
        summaries = movie_answers.summaries(user, movies)
        return Response([MovieSummarySerializer(entry).data for entry in summaries])

    @extend_schema(
        operation_id="movie_create",
        description=(
            "Make a movie with these photos as clips, in this order. 400 unknown_photo "
            "for an id that is not one of the user's photos."
        ),
        request=MovieCreateRequest,
        responses={201: MovieSerializer},
    )
    def post(self, request: Request) -> Response:
        data = parse_body(request, MovieCreateRequest)
        user = request_user(request)
        photo_ids = [str(photo_id) for photo_id in data.get("photo_ids", [])]
        try:
            movie = store.create_movie(user, data["title"], photo_ids, data["aspect"])
        except DocumentError as error:
            raise _invalid(error) from error
        return Response(_detail(request, movie.pk), status=status.HTTP_201_CREATED)


class MovieView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="movie_retrieve",
        description="The movie with its document, its clips' media and its music file.",
        responses={200: MovieSerializer},
    )
    def get(self, request: Request, movie_id: uuid.UUID) -> Response:
        return Response(_detail(request, movie_id))

    @extend_schema(
        operation_id="movie_update",
        description=(
            "Save the title and the document. 400 invalid_document, unknown_photo, "
            "too_large or too_long naming the field; 409 movie_moved_on when "
            "base_version is not the stored version."
        ),
        request=MovieUpdateRequest,
        responses={
            200: MovieSerializer,
            409: OpenApiResponse(
                description="movie_moved_on: the stored version is another one"
            ),
        },
    )
    def put(self, request: Request, movie_id: uuid.UUID) -> Response:
        movie = _movie(request, movie_id)
        data = parse_body(request, MovieUpdateRequest)
        try:
            store.save_movie(
                movie.pk,
                request_user(request),
                data["title"],
                data["document"],
                data["base_version"],
            )
        except DocumentError as error:
            raise _invalid(error) from error
        except exports.MovieMovedOnError as error:
            raise MovieMovedOn(MOVED_ON, error.version) from error
        return Response(_detail(request, movie_id))

    @extend_schema(
        operation_id="movie_destroy",
        description="Delete the project and its files; exported videos stay in the library.",
        responses={204: None},
    )
    def delete(self, request: Request, movie_id: uuid.UUID) -> Response:
        movie = _movie(request, movie_id)
        store.delete_movie(movie.pk, request_user(request))
        return Response(status=status.HTTP_204_NO_CONTENT)


class MovieDuplicateView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="movie_duplicate",
        description=(
            "Copy the movie with its document and its music file, titled title or as "
            "the movie is; the export is not copied."
        ),
        request=MovieDuplicateRequest,
        responses={201: MovieSerializer},
    )
    def post(self, request: Request, movie_id: uuid.UUID) -> Response:
        movie = _movie(request, movie_id)
        data = parse_body(request, MovieDuplicateRequest)
        copy = store.duplicate_movie(movie.pk, request_user(request), data.get("title"))
        return Response(_detail(request, copy.pk), status=status.HTTP_201_CREATED)


class MovieMediaView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="movie_media",
        description="The media entries of photos about to be added to a movie.",
        request=MovieMediaRequest,
        responses={200: MovieMediaResponse},
    )
    def post(self, request: Request) -> Response:
        data = parse_body(request, MovieMediaRequest)
        photo_ids = [str(photo_id) for photo_id in data["photo_ids"]]
        media = movie_answers.media_answer(request_user(request), photo_ids)
        return Response(MovieMediaResponse({"media": media}).data)


def _uploaded_path(upload: UploadedFile, folder: str) -> tuple[str, bool]:
    temporary = getattr(upload, "temporary_file_path", None)
    if callable(temporary):
        path = temporary()
        if isinstance(path, str):
            return path, False
    handle, path = tempfile.mkstemp(dir=folder, prefix=".upload-", suffix=".part")
    with os.fdopen(handle, "wb") as out:
        for chunk in upload.chunks():
            out.write(chunk)
    return path, True


class MovieMusicView(APIView):
    permission_classes = [IsAuthenticated]
    authentication_classes = (JWTCookieAuthentication, ThrottledBasicAuthentication)
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    @extend_schema(
        operation_id="movie_music_retrieve",
        description="The music file, an AAC M4A; answers byte ranges.",
        responses={
            (200, "audio/mp4"): OpenApiResponse(
                OpenApiTypes.BINARY, description="The music"
            ),
            (206, "audio/mp4"): OpenApiResponse(
                OpenApiTypes.BINARY,
                description="The byte range a Range header asked for",
            ),
        },
    )
    def get(self, request: Request, movie_id: uuid.UUID) -> HttpResponseBase:
        movie = _movie(request, movie_id)
        path = files.music_path(movie.pk, movie.music_file)
        if path is None or not os.path.isfile(path):
            raise NotFound("The movie has no music.", code="no_music")
        response: HttpResponseBase
        if not getattr(settings, "SERVE_FRONTEND", False):
            response = HttpResponse()
            response["Content-Type"] = MUSIC_TYPE
            response["X-Accel-Redirect"] = (
                f"/protected_media/movies/{movie.pk}/{movie.music_file}"
            )
        else:
            handle = open(path, "rb")
            response = ranged_response(
                handle, file_size(handle), request.headers.get("Range"), MUSIC_TYPE
            )
        response["Cache-Control"] = "private, no-cache"
        return response

    @extend_schema(
        operation_id="movie_music_update",
        description=(
            "Upload the music (multipart file, at most 100 MB and 60 minutes); it is "
            "converted to AAC. 400 not_audio, too_large, or convert_timeout when "
            "converting it takes over 50 s."
        ),
        request={"multipart/form-data": MovieMusicRequest},
        responses={200: MovieSerializer},
    )
    def put(self, request: Request, movie_id: uuid.UUID) -> Response:
        movie = _movie(request, movie_id)
        upload = parse_body(request, MovieMusicRequest)["file"]
        if upload.size is not None and upload.size > music.MAX_MUSIC_BYTES:
            raise serializers.ValidationError(
                {"file": ["The file is over 100 MB."]}, code="too_large"
            )
        folder = files.movie_dir(movie.pk)
        os.makedirs(folder, exist_ok=True)
        source, owned = _uploaded_path(upload, folder)
        converted = os.path.join(folder, f".music-{uuid.uuid4().hex}.part")
        try:
            duration = music.convert(source, converted)
            store.set_music(
                movie.pk,
                request_user(request),
                store.MusicFile(converted, upload.name or "", duration),
            )
        except music.NotAudioError as error:
            raise serializers.ValidationError(
                {"file": [NOT_AUDIO]}, code="not_audio"
            ) from error
        except music.ConvertTimeoutError as error:
            raise serializers.ValidationError(
                {"file": [CONVERT_TIMEOUT]}, code="convert_timeout"
            ) from error
        finally:
            files.remove_path(converted)
            if owned:
                files.remove_path(source)
        return Response(_detail(request, movie_id))

    @extend_schema(
        operation_id="movie_music_destroy",
        description="Remove the music file.",
        responses={204: None},
    )
    def delete(self, request: Request, movie_id: uuid.UUID) -> Response:
        movie = _movie(request, movie_id)
        store.clear_music(movie.pk, request_user(request))
        return Response(status=status.HTTP_204_NO_CONTENT)


class MovieExportView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = (MultiPartParser, FormParser)

    @extend_schema(
        operation_id="movie_export_create",
        description=(
            "Queue the export of the version base_version, with one PNG per shown title "
            "named title-<title id> (RGBA, the frame's size, at most 4 MB). 400 "
            "empty_movie, clips_missing, invalid_title, or the library's problem; 409 "
            "movie_moved_on or export_running."
        ),
        request={"multipart/form-data": MovieExportRequest},
        responses={202: MovieExportSerializer},
    )
    def post(self, request: Request, movie_id: uuid.UUID) -> Response:
        movie = _movie(request, movie_id)
        data = parse_body(request, MovieExportRequest)
        user = request_user(request)
        try:
            exported = exports.start_export(
                user, movie.pk, data["base_version"], data["titles"]
            )
        except exports.ExportRefusedError as error:
            raise serializers.ValidationError(
                {error.field: [error.message]}, code=error.code
            ) from error
        except DocumentError as error:
            raise _invalid(error) from error
        except exports.MovieMovedOnError as error:
            raise MovieMovedOn(MOVED_ON, error.version) from error
        except exports.ExportRunningError as error:
            raise ExportRunning() from error
        except exports.ClipsMissingError as error:
            raise ClipsMissing(error.clip_ids) from error
        job = exports.jobs_of([exported]).get(exported.export_job_id)
        state = exports.export_state(exported, job)
        return Response(
            MovieExportSerializer(asdict(state)).data, status=status.HTTP_202_ACCEPTED
        )

    @extend_schema(
        operation_id="movie_export_destroy",
        description="Cancel the movie's running export; 204 also when none runs.",
        responses={204: None},
    )
    def delete(self, request: Request, movie_id: uuid.UUID) -> Response:
        movie = _movie(request, movie_id)
        exports.cancel_export(request_user(request), movie.pk)
        return Response(status=status.HTTP_204_NO_CONTENT)
