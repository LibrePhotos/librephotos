"""Endpoints that start background jobs (through ``api.jobs.start``)."""

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.user_locks import lock_users
from api.albums.auto_albums import delete_missing_photos
from api.classification.captioning import captioning_available
from api.directory_watcher import scan_photos
from api.directory_watcher.content_check import (
    FolderError,
    check_file_contents_job,
    resolve_folder,
)
from api.directory_watcher.removed_paths import detach_removed, plan_removal
from api.drf.exceptions import Conflict
from api.drf.params import parse_body
from api.drf.request_user import request_user
from api.faces.deduplicate import deduplicate_faces_job
from api.jobs.start import start_job
from api.metadata.date_rules_job import reapply_date_rules_job
from api.models import LongRunningJob
from api.models.user import User
from api.photos.library_files import rescan_targets, scannable_files
from api.photos.missing_library import missing_library
from api.photos.outside_library import trash_photos_outside_library_job
from api.photos.retention import empty_trash_job, trashed_photos
from api.runtime.features import feature_enabled
from api.runtime.ml_models import (
    ask_for_captioning_model,
    captioning_model_prerequisites,
    download_missing_models,
    missing_models_prerequisites,
    ocr_model_prerequisites,
)
from api.serializers.job import (
    CaptionsJobStartedResponseSerializer,
    CheckFileContentsRequest,
    FindThingsRequest,
    GenerateCaptionsRequest,
    GenerateOcrRequest,
    JobStartedResponseSerializer,
    RescanPhotosRequest,
    RescanPhotosResponseSerializer,
    ScanFilesRequest,
    ScanFilesResponseSerializer,
    TrashCountResponseSerializer,
)
from api.thumbnails.metadata import strip_thumbnail_metadata_job


def _validate_scan_directory(user: User, requester: User) -> None:
    problem = missing_library(user, for_admin=requester.is_staff)
    if problem is not None:
        raise ValidationError(problem.message, code=problem.code)


def _managed_user(user_id: int) -> User:
    """The active user an admin acts for; 404 for an unknown or deactivated one."""
    owner = User.objects.filter(pk=user_id, is_active=True).first()
    if owner is None:
        raise NotFound("No such user.")
    return owner


def _start_photo_scan(user: User, directory: str, full_scan: bool = False) -> Response:
    response = start_job(
        user,
        LongRunningJob.JOB_SCAN_PHOTOS,
        scan_photos,
        user,
        full_scan,
        scan_directory=directory,
        description="the photo scan",
    )
    download_missing_models(user)
    return response


class ScanPhotosView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        return self._scan_photos(request)

    @extend_schema(
        deprecated=True,
        description="Use POST method instead",
        responses=JobStartedResponseSerializer,
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        return self._scan_photos(request)

    def _scan_photos(self, request: Request) -> Response:
        user = request_user(request)
        _validate_scan_directory(user, user)
        return _start_photo_scan(user, user.scan_directory)


class ScanUserPhotosView(APIView):
    """Scan another user's library from the Admin Area (#2037).

    The same scan as that user's own Scan button: the job is started as them,
    so it reads only their library (the scan directory and every further
    library folder, #123), shows in their job list and counts as their scan
    (a second one while it runs is a 409). Admins only, since
    an admin is who sets the scan directory. 404 for an unknown or
    deactivated user, 400 when the user has no scan directory or it is gone.
    """

    permission_classes = (IsAdminUser,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(
        self, request: Request, user_id: int, format: str | None = None
    ) -> Response:
        owner = _managed_user(user_id)
        _validate_scan_directory(owner, request_user(request))
        return _start_photo_scan(owner, owner.scan_directory)


class TrashPhotosOutsideLibraryView(APIView):
    """Move a user's photos outside their library to their trash, as a job (#2036).

    The user edit dialog starts it after the admin saved another scan
    directory and chose to move the photos left outside it. Nothing changes
    owner and no file is touched: the photos can be restored from the user's
    trash until it is emptied. The job is started as the user and reads their
    library when it runs. Admins only; 404 for an unknown or deactivated user,
    409 while one runs for them.
    """

    permission_classes = (IsAdminUser,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(
        self, request: Request, user_id: int, format: str | None = None
    ) -> Response:
        owner = _managed_user(user_id)
        return start_job(
            owner,
            LongRunningJob.JOB_TRASH_PHOTOS_OUTSIDE_LIBRARY,
            trash_photos_outside_library_job,
            owner,
            description="moving the photos outside the library to the trash",
        )


class FullScanPhotosView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        return self._scan_photos(request)

    @extend_schema(
        deprecated=True,
        description="Use POST method instead",
        responses=JobStartedResponseSerializer,
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        return self._scan_photos(request)

    def _scan_photos(self, request: Request) -> Response:
        user = request_user(request)
        _validate_scan_directory(user, user)
        return _start_photo_scan(user, user.scan_directory, full_scan=True)


def _start_file_scan(
    user: User, paths: list[str], force_files: bool, description: str
) -> Response:
    """Scan ``paths``, a list of the user's files, as a Scan Photos job.

    Not a library scan, so it never becomes the change baseline of the next
    one (#2192); its follow-ups only cover what is new.
    """
    response = start_job(
        user,
        LongRunningJob.JOB_SCAN_PHOTOS,
        scan_photos,
        user,
        False,
        scan_files=paths,
        force_files=force_files,
        description=description,
    )
    download_missing_models(user)
    return response


class RescanPhotosView(APIView):
    """Read the files of some of the requester's photos again (#2214).

    Also the files that did not change: their thumbnails, metadata, date and
    hashes are read and rendered again. Dates set by hand, locations, captions
    and albums stay (exif-data.md, How a rescan treats your edits). Faces are
    not detected again; that is ``POST /api/scanfaces`` with ``photo_ids``.
    404 when none of the photos is the requester's, 400 when none has a file
    left in their library, 409 while a scan runs.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=RescanPhotosRequest, responses=RescanPhotosResponseSerializer
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        photo_ids = parse_body(request, RescanPhotosRequest)["photo_ids"]
        targets = rescan_targets(user, photo_ids)
        if not targets.found:
            raise NotFound("None of these photos is yours.")
        if not targets.paths:
            raise ValidationError(
                "None of these photos has a file in your library any more.",
                code="no_files_to_scan",
            )
        response = _start_file_scan(
            user, targets.paths, True, "the rescan of the selected photos"
        )
        response.data["photo_count"] = targets.photo_count
        response.data["file_count"] = len(targets.paths)
        return response


class ScanFilesView(APIView):
    """Scan files an outside process says are new or changed (#900), forget gone ones.

    For a folder watcher (inotify, watchfiles) next to the library: it sends
    the paths, as the server sees them, with the user's credentials. Only
    paths inside the requester's scan directory or upload folder are used;
    the answer lists the paths it left out.

    ``paths``: existing files, and folders whose files are walked (#2727),
    are scanned. A file is read when it is new or changed, as on an
    incremental scan. 409 while a scan of the requester's runs (send the
    paths again later); nothing changes then.

    ``removed_paths``: files deleted or moved away, or folders of them, are
    detached from the requester's photos and flagged missing at once (#2728).
    409 (``library_unavailable``) when the library looks unmounted or too
    much of it would go missing; nothing changes then.

    400 when no path of either list is left.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(request=ScanFilesRequest, responses=ScanFilesResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        body = parse_body(request, ScanFilesRequest)
        kept, ignored = scannable_files(user, body["paths"], folders=True)
        removal = plan_removal(user, body["removed_paths"])
        if removal.problem is not None:
            raise Conflict(removal.problem, code="library_unavailable")
        if not kept and not removal.matched:
            raise ValidationError(
                "None of the paths is a file or folder in your library.",
                code="no_files_to_scan",
            )
        with transaction.atomic():
            lock_users([user.pk])
            removed_count = detach_removed(removal)
            response = _scan_kept_files(user, kept)
        response.data["file_count"] = len(kept)
        response.data["removed_count"] = removed_count
        response.data["ignored_paths"] = ignored + removal.ignored
        return response


def _scan_kept_files(user: User, kept: list[str]) -> Response:
    """Start the scan of ``kept``; an answer without a job when it is empty."""
    if not kept:
        return Response({"status": True, "job_id": None, "job_ids": []})
    return _start_file_scan(user, kept, False, "the scan of the given files")


class DeleteMissingPhotosView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        return self._delete_missing_photos(request, format)

    @extend_schema(
        deprecated=True,
        description="Use POST method instead",
        responses=JobStartedResponseSerializer,
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        return self._delete_missing_photos(request, format)

    def _delete_missing_photos(
        self, request: Request, format: str | None = None
    ) -> Response:
        user = request_user(request)
        return start_job(
            user,
            LongRunningJob.JOB_DELETE_MISSING_PHOTOS,
            delete_missing_photos,
            user,
            description="the missing-photo cleanup",
        )


class ClassifyMediaView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        from api.directory_watcher.processing_jobs import classify_media

        user = request_user(request)
        return start_job(
            user,
            LongRunningJob.JOB_CLASSIFY_MEDIA,
            classify_media,
            user,
            description="media classification",
        )


class GenerateOcrView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(request=GenerateOcrRequest, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        from api.directory_watcher.processing_jobs import generate_ocr

        user = request_user(request)
        full_scan = parse_body(request, GenerateOcrRequest)["full_scan"]
        return start_job(
            user,
            LongRunningJob.JOB_GENERATE_OCR,
            generate_ocr,
            user,
            full_scan=full_scan,
            # By hand, the photos the follow-ups gave up on are tried again.
            retry_given_up=not full_scan,
            description="text recognition",
            prerequisites=ocr_model_prerequisites(user),
        )


class GenerateCaptionsView(APIView):
    """Caption the requester's photos, as a job (#2211).

    Refused (403) while captioning is off: the feature switch, or the
    captioning model set to "None". When the model is not on disk yet its
    download is chained in front and the answer says so (``downloads_model``).
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=GenerateCaptionsRequest,
        responses=CaptionsJobStartedResponseSerializer,
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        from api.directory_watcher.processing_jobs import generate_captions

        if not captioning_available():
            raise PermissionDenied("Image captioning is disabled")
        user = request_user(request)
        full_scan = parse_body(request, GenerateCaptionsRequest)["full_scan"]
        ask_for_captioning_model()
        prerequisites = captioning_model_prerequisites(user)
        response = start_job(
            user,
            LongRunningJob.JOB_GENERATE_CAPTIONS,
            generate_captions,
            user,
            full_scan=full_scan,
            description="caption generation",
            prerequisites=prerequisites,
        )
        response.data["downloads_model"] = bool(prerequisites)
        return response


class FindThingsView(APIView):
    """Find the things in the requester's photos with OpenCLIP, as a job (#2765).

    Without ``full_scan`` the photos that have no things yet; with it every
    photo again, after the list of things (``custom_tags.txt``) or the
    confidence changed. Only the things and their albums are replaced, never
    the user's own tags. Refused (403) while Things are turned off; a second
    start while one runs is a 409.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(request=FindThingsRequest, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        from api.directory_watcher.processing_jobs import generate_tags

        if not feature_enabled("SCENE_CLASSIFICATION"):
            raise PermissionDenied("Things are turned off")
        user = request_user(request)
        full_scan = parse_body(request, FindThingsRequest)["full_scan"]
        return start_job(
            user,
            LongRunningJob.JOB_GENERATE_TAGS,
            generate_tags,
            user,
            full_scan=full_scan,
            description="finding things",
            prerequisites=missing_models_prerequisites(user),
        )


class StripThumbnailMetadataView(APIView):
    """Start removing photo details from old thumbnails (#2321).

    The thumbnails of every user are walked, so only an admin may start it.
    """

    permission_classes = (IsAdminUser,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        return start_job(
            user,
            LongRunningJob.JOB_STRIP_THUMBNAIL_METADATA,
            strip_thumbnail_metadata_job,
            user,
            description="the thumbnail metadata cleanup",
        )


class EmptyTrashView(APIView):
    """Permanently delete every photo in the requester's trash, as a job (#2203).

    Delete permanently on a select-all deletes in the request and runs into
    the gateway timeout on a large trash. This answers at once with the job;
    the job deletes the photos and their files. Only the requester's own
    photos; a second start while one runs is a 409.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        responses=TrashCountResponseSerializer,
        description="How many photos emptying the requester's trash would delete.",
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        return Response({"count": trashed_photos(request_user(request)).count()})

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        return start_job(
            user,
            LongRunningJob.JOB_EMPTY_TRASH,
            empty_trash_job,
            user,
            description="emptying the trash",
        )


class ReapplyDateRulesView(APIView):
    """Read the date of the requester's photos again with their current date
    rules (#437).

    Only the requester's own photos; a date set by hand stays and nothing is
    written to the files. A second start while one runs is a 409.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        return start_job(
            user,
            LongRunningJob.JOB_REAPPLY_DATE_RULES,
            reapply_date_rules_job,
            user,
            description="applying the date rules",
        )


class LookUpPlacesView(APIView):
    """Look the place names of every photo up again with the current Map
    Provider (#2302).

    Switching the provider renames nothing by itself; this asks it again for
    every user's photos, so only an admin may start it. A 400 while reverse
    geocoding is turned off, a 409 while one runs.
    """

    permission_classes = (IsAdminUser,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        from api.directory_watcher.processing_jobs import look_up_places

        if not feature_enabled("REVERSE_GEOCODING"):
            raise ValidationError(
                "Reverse geocoding is turned off (FEATURE_REVERSE_GEOCODING).",
                code="reverse_geocoding_disabled",
            )
        user = request_user(request)
        return start_job(
            user,
            LongRunningJob.JOB_LOOK_UP_PLACES,
            look_up_places,
            user,
            description="looking up place names",
        )


class DeduplicateFacesView(APIView):
    """Delete the duplicate faces of every photo, as a job (#2030).

    Two overlapping faces of one photo are one face found twice; the
    labelled one stays. The photos of every user are walked, so only an
    admin may start it; ``manage.py deduplicate_faces`` does the same. A
    second start while one runs is a 409.
    """

    permission_classes = (IsAdminUser,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        return start_job(
            user,
            LongRunningJob.JOB_DEDUPLICATE_FACES,
            deduplicate_faces_job,
            user,
            description="face deduplication",
        )


class CheckFileContentsView(APIView):
    """Read every indexed file again and re-index the ones whose contents
    changed with their date kept (#2040).

    For files replaced by a tool that keeps the modification time (``cp -p``,
    ``rsync --times``), which the scan never reads again. Every user's
    library, or ``user_id``'s; ``folder`` (relative to that user's scan
    directory) narrows it to one folder. It reads every byte, so only an
    admin may start it. A 400 for an unknown user or a folder outside the
    scan directory, a 409 while one runs.
    """

    permission_classes = (IsAdminUser,)

    @extend_schema(
        request=CheckFileContentsRequest, responses=JobStartedResponseSerializer
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        body = parse_body(request, CheckFileContentsRequest)
        user_id, folder = _check_scope(body["user_id"], body["folder"])
        admin = request_user(request)
        return start_job(
            admin,
            LongRunningJob.JOB_CHECK_FILE_CONTENTS,
            check_file_contents_job,
            admin,
            user_id=user_id,
            folder=folder,
            description="checking the file contents",
        )


def _check_scope(user_id: int | None, folder: str) -> tuple[int | None, str | None]:
    """The user and the absolute folder a check covers, or a 400 naming the field."""
    if user_id is None:
        if folder:
            raise ValidationError({"folder": "Choose a user to check one folder."})
        return None, None
    user = User.objects.filter(pk=user_id).first()
    if user is None:
        raise ValidationError({"user_id": "There is no such user."})
    if not folder:
        return user.pk, None
    try:
        return user.pk, resolve_folder(user, folder)
    except FolderError as error:
        raise ValidationError({"folder": str(error)}) from error
