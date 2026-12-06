import datetime
import errno
import logging
import os
import re
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from typing import NamedTuple, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from constance import config as site_config
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction
from django.db.models import QuerySet
from django.db.models.fields.files import FieldFile
from django.http import HttpRequest, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.utils.text import get_valid_filename
from django.views.decorators.csrf import csrf_exempt
from drf_spectacular.utils import OpenApiParameter, OpenApiTypes, extend_schema
from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import AuthenticationFailed, InvalidToken

from api.accounts.authentication import JWTCookieAuthentication
from api.albums.user_albums import (
    AlbumRefusedError,
    add_photo_to_user_album,
    upload_target_album,
)
from api.directory_watcher import create_new_image, is_valid_media
from api.drf.params import parse_body, parse_query
from api.drf.request_user import request_user
from api.jobs.queue import enqueue_task
from api.jobs.upload_import import (
    attach_upload,
    import_uploaded_photo,
    seal_upload_imports,
)
from api.jobs.upload_status import upload_status
from api.metadata.datetime_rules import CaptureTime
from api.models import LongRunningJob, Photo
from api.models.album_user import AlbumUser
from api.models.user import User
from api.photos.media_files import calculate_hash
from api.photos.missing_library import missing_library
from api.photos.no_replace import discard, stage_beside
from api.photos.upload_copies import (
    UPLOAD_DEVICE,
    NoFreeNameError,
    candidate_names,
    discard_unheld,
    hold_uploads,
    publish,
)
from api.serializers.job import with_job_relations
from api.serializers.upload import (
    UploadCompleteRequest,
    UploadExistsSerializer,
    UploadSealRequest,
    UploadSealResponse,
    UploadStatusQuery,
    UploadStatusSerializer,
)
from chunked_upload.constants import http_status
from chunked_upload.exceptions import ChunkedUploadError
from chunked_upload.models import ChunkedUpload
from chunked_upload.response import Response as ChunkedResponse
from chunked_upload.views import ChunkedUploadCompleteView, ChunkedUploadView

logger = logging.getLogger(__name__)


# Epoch milliseconds have at least 11 digits from 1970-04-26 on; a shorter
# number is a compact date ("20251011") or garbage, not a 1970 timestamp.
_EPOCH_MS = re.compile(r"-?\d{11,}")
_EPOCH = datetime.datetime(1970, 1, 1, tzinfo=datetime.UTC)
# UTC offsets in use run from -12:00 to +14:00.
_MAX_UTC_OFFSET_MINUTES = 14 * 60


def parse_utc_offset(raw: str | None) -> datetime.timedelta | None:
    """A client's UTC offset in minutes east of UTC (``-420`` for UTC-7, the
    sign of ISO 8601, not of JavaScript's ``getTimezoneOffset()``), or None
    when absent or out of range."""
    if raw is None or not re.fullmatch(r"[+-]?\d{1,4}", raw.strip()):
        return None
    minutes = int(raw)
    if abs(minutes) > _MAX_UTC_OFFSET_MINUTES:
        return None
    return datetime.timedelta(minutes=minutes)


def parse_device_timestamp(
    raw: str | int | None,
    utc_offset: datetime.timedelta | None = None,
    default_timezone: str = "UTC",
) -> datetime.datetime | None:
    """The local time a client says a photo was taken (doc 04 §5), or None
    when absent or unparseable.

    Returned as the local wall clock labelled UTC, as ``Photo.timestamp`` and
    ``exif_timestamp`` hold every capture time:

    - ISO 8601 with an offset or ``Z``: the wall clock in that offset;
    - ISO 8601 without one: the wall clock as given;
    - epoch milliseconds (an integer of 11 digits or more): an instant with no
      zone, shown at ``utc_offset`` when the client sent it, else in the
      owner's ``default_timezone``.
    """
    if raw is None:
        return None
    text = str(raw).strip()
    if _EPOCH_MS.fullmatch(text):
        try:
            instant = _EPOCH + datetime.timedelta(milliseconds=int(text))
        except OverflowError:
            return None
        if utc_offset is not None:
            local = instant + utc_offset
        else:
            local = instant.astimezone(_zone(default_timezone))
        return local.replace(tzinfo=datetime.UTC)
    if text.lstrip("+-").isdigit():
        # Too short for epoch milliseconds, and fromisoformat would read
        # eight digits as an ISO basic date.
        return None
    try:
        parsed = datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed.replace(tzinfo=datetime.UTC)


def device_time_offset(
    raw: str | int | None, utc_offset: datetime.timedelta | None
) -> int | None:
    """The UTC offset, in minutes east of UTC, of the wall clock
    ``parse_device_timestamp`` reads from ``raw`` (#2768): the one an ISO 8601
    value states, else the client's ``device_tz_offset``."""
    text = "" if raw is None else str(raw).strip()
    try:
        stated = datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        stated = None
    offset = stated.utcoffset() if stated is not None else None
    if offset is None:
        offset = utc_offset
    return None if offset is None else int(offset.total_seconds()) // 60


def device_capture_time(
    form: Mapping[str, str], default_timezone: str
) -> CaptureTime | None:
    """The capture time a client states for an upload (doc 04 §5, #614), with
    its UTC offset: ``device_created_at``, else ``device_modified_at``, which
    stands in when the device has no creation time."""
    utc_offset = parse_utc_offset(form.get("device_tz_offset"))
    for field in ("device_created_at", "device_modified_at"):
        raw = form.get(field)
        local = parse_device_timestamp(raw, utc_offset, default_timezone)
        if local is not None:
            return CaptureTime(local, device_time_offset(raw, utc_offset))
    return None


def _zone(name: str) -> datetime.tzinfo:
    try:
        return ZoneInfo(name or "UTC")
    except ZoneInfoNotFoundError, ValueError:
        return datetime.UTC


def _forbidden(detail: str) -> ChunkedUploadError:
    return ChunkedUploadError(
        status=http_status.HTTP_403_FORBIDDEN,
        detail=detail,
    )


def _bad_request(detail: str) -> ChunkedUploadError:
    return ChunkedUploadError(
        status=http_status.HTTP_400_BAD_REQUEST,
        detail=detail,
    )


def _conflict(detail: str) -> ChunkedUploadError:
    return ChunkedUploadError(status=http_status.HTTP_409_CONFLICT, detail=detail)


WRITE_REFUSED = frozenset({errno.EACCES, errno.EPERM, errno.EROFS})


def _write_problem(
    user: User, folder: str, error: OSError
) -> ChunkedUploadError | None:
    another_folder = (
        "choose another Upload folder for this user in the Admin area under Users."
    )
    if error.errno == errno.ENOSPC:
        message = (
            f"There is no space left in {folder}. Free some space, or {another_folder}"
            if user.is_staff
            else "There is no space left in the folder with your photos. Free some"
            " space, or ask your administrator."
        )
        return _library_error(
            http_status.HTTP_507_INSUFFICIENT_STORAGE, "insufficient_storage", message
        )
    if error.errno not in WRITE_REFUSED:
        return None
    message = (
        f"LibrePhotos may not write to {folder}. Make it writable for LibrePhotos,"
        f" or {another_folder}"
        if user.is_staff
        else "LibrePhotos may not write to the folder with your photos. Ask your"
        " administrator to look at it."
    )
    return _library_error(
        http_status.HTTP_503_SERVICE_UNAVAILABLE, "library_not_writable", message
    )


def _library_error(status_code: int, code: str, message: str) -> ChunkedUploadError:
    return ChunkedUploadError(
        status=status_code,
        errors=[{"field": "non_field_errors", "message": message, "code": code}],
    )


@contextmanager
def _writing_to_library(user: User, folder: str) -> Iterator[None]:
    try:
        yield
    except OSError as error:
        problem = _write_problem(user, folder, error)
        if problem is None:
            raise
        logger.warning(
            "Upload of user %s not written to the library: %s",
            user.id,
            errno.errorcode.get(error.errno or 0, error.errno),
        )
        raise problem from None


def _album_error(message: str, code: str) -> ChunkedUploadError:
    """A 400 about ``album_id``, in the API's error envelope so clients can
    branch on ``code`` (``album_not_found``, ``album_locked``, ``invalid``)."""
    return ChunkedUploadError(
        status=http_status.HTTP_400_BAD_REQUEST,
        errors=[{"field": "album_id", "message": message, "code": code}],
    )


def resolve_upload_album(user: User, form: object) -> AlbumUser | None:
    """The album an upload completion names in ``album_id``, if any.

    Resolved through the owner scope before anything is written, so a refused
    album leaves the staged upload in place: the client can complete it again
    without ``album_id`` and the file still lands in the library.
    """
    request = UploadCompleteRequest(data=form)
    if not request.is_valid():
        raise _album_error("album_id must be an album id.", "invalid")
    album_id = request.validated_data.get("album_id")
    if album_id is None:
        return None
    try:
        return upload_target_album(user, album_id)
    except AlbumRefusedError as refused:
        raise _album_error(refused.message, refused.code)


def authenticate_upload_request(request: HttpRequest) -> User:
    """Resolve the uploading user for the chunked-upload views.

    These views predate the mobile client and read the JWT from a ``jwt``
    cookie, which is a browser-ism: React Native's ``fetch`` cannot reliably set
    a ``Cookie`` header (on iOS ``NSURLSession`` owns the cookie store and drops
    it), so a native client had to forge a cookie that never arrived and every
    ``/api/upload/complete/`` answered 403.

    The header is therefore checked first and the cookie kept as a fallback, so
    the web frontend is unaffected (``JWTCookieAuthentication``). These are
    plain Django views, not DRF ones, so the class is called directly and its
    failures are reported the way the chunked-upload client expects: as
    ``ChunkedUploadError`` (403).
    """
    try:
        credentials = JWTCookieAuthentication().authenticate_strict(request)
    except InvalidToken:
        raise _forbidden("Authentication credentials were invalid")
    except AuthenticationFailed:
        # A malformed header, or a token for an account that is gone or
        # deactivated.
        raise _forbidden("Authentication credentials were not provided")
    if credentials is None:
        raise _forbidden("Authentication credentials were not provided")
    user, _token = credentials
    if not isinstance(user, User):
        # simplejwt types the authenticated user loosely; the model backend
        # always returns a User, and anything else is refused like no login.
        raise _forbidden("Authentication credentials were not provided")
    return user


def _staged_path(uploaded_file: UploadedFile) -> str:
    """Filesystem path of a staged chunked upload.

    ``get_uploaded_file`` wraps the model's FileField, so ``.file`` is a
    FieldFile with a path at runtime; typeshed only knows it as a generic file
    object. Not asserted: the completion tests hand in a fake with the same
    ``.file.path`` shape, and an isinstance check would refuse it.
    """
    return cast(FieldFile, uploaded_file.file).path


def validate_scan_directory(user: User) -> None:
    problem = missing_library(user, for_admin=user.is_staff)
    if problem is not None:
        raise _bad_request(problem.message)


class UploadPhotoExists(viewsets.ViewSet):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "id",
                OpenApiTypes.STR,
                OpenApiParameter.PATH,
                description=(
                    "The file's image_hash: its MD5 hex digest followed by "
                    "the user's id (calculate_hash)"
                ),
            )
        ],
        responses=UploadExistsSerializer,
    )
    def retrieve(self, request: Request, pk: str) -> Response:
        # Only the requester's own library counts: answering for other users'
        # hashes would tell anyone which files someone else has uploaded.
        photo_id = (
            Photo.objects.owned_by(request_user(request))
            .holding_content(pk)
            .values_list("id", flat=True)
            .first()
        )
        # The id lets a client file a file it already has into an album (#612).
        return Response({"exists": photo_id is not None, "photo_id": photo_id})


class SealUploadImportsView(APIView):
    """``POST /api/upload/seal/``: the caller's upload run is over (#2737).

    The import jobs it names take no more files and finish once their files
    are processed, which starts the follow-ups. Without this call a job is
    sealed after a few idle minutes (``api.jobs.upload_import``).
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(request=UploadSealRequest, responses=UploadSealResponse)
    def post(self, request: Request) -> Response:
        job_ids = parse_body(request, UploadSealRequest)["job_ids"]
        jobs = LongRunningJob.objects.owned_by(request_user(request)).filter(
            job_id__in=job_ids
        )
        return Response({"sealed_job_ids": seal_upload_imports(jobs)})


class UploadStatusView(APIView):
    """``GET /api/upload/status/``: what the caller's uploads are doing on the server (#2739).

    The caller's upload imports still open or processing, the named ones even
    once finished, which named photos are ready, and the follow-ups' state.
    Every part is the caller's own, staff included.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(parameters=[UploadStatusQuery], responses=UploadStatusSerializer)
    def get(self, request: Request) -> Response:
        query = parse_query(request, UploadStatusQuery)
        status = upload_status(
            with_job_relations(LongRunningJob.objects.all()),
            request_user(request),
            query["job_id"],
            query["photo_id"],
        )
        return Response(UploadStatusSerializer(status).data)


class UploaderScopedMixin:
    """Tie a chunked upload to the user who authenticated the request.

    The vendored views record ``request.user`` on a new upload and resolve
    ``upload_id`` among ``request.user``'s uploads, but only when
    ``request.user`` is authenticated. These are plain Django views that
    authenticate the JWT themselves and never set it, so uploads were stored
    without a user and any authenticated caller holding an ``upload_id`` could
    append to or complete someone else's upload (completion imports the staged
    file as the caller).
    """

    model: type[ChunkedUpload]
    upload_user: User | None = None

    def check_permissions(self, request: HttpRequest) -> None:
        if not site_config.ALLOW_UPLOAD:
            raise _forbidden("Uploading is not allowed")
        self.upload_user = authenticate_upload_request(request)

    def get_queryset(self, request: HttpRequest) -> QuerySet[ChunkedUpload]:
        if self.upload_user is None:
            return self.model.objects.none()
        return self.model.objects.filter(user=self.upload_user)


@method_decorator(csrf_exempt, name="dispatch")
class UploadPhotosChunked(UploaderScopedMixin, ChunkedUploadView):
    model = ChunkedUpload

    # To-Do: Check if file is allowed type

    def get_extra_attrs(self, request: HttpRequest) -> Mapping[str, object]:
        return {"user": self.upload_user}

    def create_chunked_upload(
        self, save: bool = False, **attrs: object
    ) -> ChunkedUpload:
        """Creates new chunked upload instance. Called if no 'upload_id' is
        found in the POST data.
        """
        chunked_upload = self.model(**attrs)
        # file starts empty
        chunked_upload.file.save(name="tmp", content=ContentFile(""), save=save)
        return chunked_upload


class IncomingUpload(NamedTuple):
    user: User
    folder: str
    filename: str
    image_hash: str
    device_time: CaptureTime | None
    album: AlbumUser | None


@method_decorator(csrf_exempt, name="dispatch")
class UploadPhotosChunkedComplete(UploaderScopedMixin, ChunkedUploadCompleteView):
    model = ChunkedUpload
    # Set by import_photo for the response (get_response_data).
    import_job_id: str | None = None
    photo_id: str | None = None

    def delete_chunked_upload(
        self, request: HttpRequest, uploaded_file: UploadedFile
    ) -> None:
        chunked_upload = get_object_or_404(
            self.get_queryset(request), upload_id=request.POST.get("upload_id")
        )
        # Release our handle on the staged file before removing it; a
        # still-open handle makes the delete fail outright on Windows and
        # leaks a descriptor everywhere else.
        uploaded_file.close()
        chunked_upload.delete(delete_file=True)

    def import_photo(
        self,
        user: User,
        photo_path: str,
        device_time: CaptureTime | None = None,
        album: AlbumUser | None = None,
    ) -> None:
        """Make the photo and queue its processing, counted on the user's
        Import Uploads job (#2737), whose id the response carries.

        One transaction: the photo, the count and the task (the broker's
        queue is in the same database) are all written or none is, so a
        failure leaves no photo that nothing processes. A file that makes no
        photo (a sidecar, embedded media) has nothing to process and is not
        counted.
        """
        with transaction.atomic():
            photo = create_new_image(user, photo_path)
            if photo is None:
                return
            job = attach_upload(user)
            enqueue_task(
                import_uploaded_photo,
                str(photo.pk),
                photo_path,
                job.job_id,
                device_time=(device_time.local_time, device_time.utc_offset)
                if device_time
                else None,
                album_id=album.id if album else None,
            )
        self.import_job_id = job.job_id
        self.photo_id = str(photo.pk)

    def copy_and_import(self, upload: IncomingUpload, staged_path: str) -> bool:
        temporary = stage_beside(staged_path, upload.folder)
        try:
            return self.publish_and_import(upload, temporary)
        finally:
            discard(temporary)

    def publish_and_import(self, upload: IncomingUpload, temporary: str) -> bool:
        with transaction.atomic():
            hold_uploads(upload.folder)
            if self.existing_photo(upload.user, upload.image_hash):
                return False
            names = candidate_names(upload.folder, upload.filename, upload.image_hash)
            copy = publish(upload.user, temporary, names, upload.image_hash)
            try:
                self.import_photo(
                    upload.user,
                    copy.path,
                    device_time=upload.device_time,
                    album=upload.album,
                )
            except Exception:
                discard_unheld(copy)
                raise
        return True

    def on_completion(
        self, uploaded_file: UploadedFile, request: HttpRequest
    ) -> HttpResponse | None:
        """Import the staged upload, deleting it last.

        Until the staged upload is deleted, a failure leaves it for a retry of
        the completion (``ChunkedUploadCompleteView`` reopens it).
        """
        user = authenticate_upload_request(request)
        validate_scan_directory(user)
        album = self.target_album(user, request, uploaded_file)

        # The staged file is "<upload_id>.part": the client's name carries the
        # extension a RAW is recognised by (a CR3 no image loader opens).
        client_name = str(request.POST.get("filename") or "")
        if not is_valid_media(_staged_path(uploaded_file), user, name=client_name):
            self.delete_chunked_upload(request, uploaded_file)
            raise _bad_request("File type not allowed")

        # Sanitize file name. get_valid_filename applies str() itself, so
        # wrapping a missing value here changes nothing.
        filename = get_valid_filename(str(request.POST.get("filename")))

        # To-Do: Get origin device
        device = UPLOAD_DEVICE
        folder = os.path.join(user.upload_root(), device)

        with _writing_to_library(user, folder):
            os.makedirs(folder, exist_ok=True)

        # Hashed and copied from the staged file on disk: read into memory,
        # a large video cost the web worker its whole size in RAM.
        staged_path = _staged_path(uploaded_file)
        image_hash = calculate_hash(user, staged_path)
        if self.existing_photo(user, image_hash) is not None:
            return self.answer_duplicate(
                user, image_hash, album, request, uploaded_file
            )

        # Optional client-supplied capture time, used as a timestamp fallback
        # for photos that carry no EXIF date (doc 04 §5, issue #614).
        device_time = device_capture_time(request.POST, user.default_timezone)
        upload = IncomingUpload(
            user=user,
            folder=folder,
            filename=filename,
            image_hash=image_hash,
            device_time=device_time,
            album=album,
        )
        try:
            with _writing_to_library(user, folder):
                imported = self.copy_and_import(upload, staged_path)
        except NoFreeNameError:
            self.delete_chunked_upload(request, uploaded_file)
            raise _conflict("Every name for this upload holds another file") from None
        if not imported:
            return self.answer_duplicate(
                user, image_hash, album, request, uploaded_file
            )
        self.delete_chunked_upload(request, uploaded_file)
        return None

    def answer_duplicate(
        self,
        user: User,
        image_hash: str,
        album: AlbumUser | None,
        request: HttpRequest,
        uploaded_file: UploadedFile,
    ) -> HttpResponse:
        """The answer for a file the library already holds; the upload goes."""
        existing = self.existing_photo(user, image_hash)
        if album and existing:
            # A file the library already holds still goes into the album
            # it was uploaded to (#612).
            add_photo_to_user_album(existing, album.id)
        self.delete_chunked_upload(request, uploaded_file)
        # The chunked-upload views are plain Django views: their own
        # Response renders itself, a DRF one would not.
        return ChunkedResponse(
            {
                "detail": "Photo duplicated. No new import performed.",
                "photo_id": existing.pk if existing else None,
            },
            status=http_status.HTTP_200_OK,
        )

    def target_album(
        self, user: User, request: HttpRequest, uploaded_file: UploadedFile
    ) -> AlbumUser | None:
        """The album the upload goes into (#612), or the refusal.

        A refused album keeps the staged upload for a completion without
        it, so our handle on the staged file is released first: an open
        handle would make that completion's delete fail on Windows.
        """
        try:
            return resolve_upload_album(user, request.POST)
        except ChunkedUploadError:
            uploaded_file.close()
            raise

    def existing_photo(self, user: User, image_hash: str) -> Photo | None:
        """The user's photo of a duplicate upload, if the library has one."""
        return Photo.objects.owned_by(user).holding_content(image_hash).first()

    def get_response_data(
        self, chunked_upload: ChunkedUpload, request: HttpRequest
    ) -> Mapping[str, object]:
        """The import job counting this upload and the photo it made (#2737),
        ``None`` when the file made no photo."""
        return {"job_id": self.import_job_id, "photo_id": self.photo_id}
