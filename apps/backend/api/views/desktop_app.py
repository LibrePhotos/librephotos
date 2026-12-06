import logging
import uuid

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import (
    APIException,
    NotFound,
    PermissionDenied,
    Throttled,
)
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.authentication import PasswordCheckedJWTAuthentication
from api.accounts.this_computer import IsFromThisComputer, from_this_computer
from api.accounts.throttling import ShowInFolderRateThrottle
from api.drf.exceptions import Conflict, ServiceUnavailable
from api.drf.params import parse_body
from api.drf.request_user import request_user
from api.models import Photo, User
from api.photos import show_in_folder
from api.photos.allowed_folders import no_access_problem, problem_detail
from api.photos.library_drives import library_drives
from api.photos.right_drive import (
    ANOTHER_DRIVE,
    DRIVE_NOT_CONNECTED,
    drive_problem_text,
)
from api.photos.show_in_folder import Outcome
from api.runtime import desktop_app, start_with_computer
from api.serializers.desktop_app import (
    DesktopAppInfo,
    DesktopAppSerializer,
    QuitDesktopAppRequest,
    ShownInFolderSerializer,
    StartWithComputerRequest,
)
from api.updates.install import running_job
from api.views.missing_file import missing_file

NOT_SUPPORTED = "This LibrePhotos is not the desktop program."
NOT_IN_LIBRARY = "The photo's file is not in a folder of your library."
DRIVE_PROBLEMS = {
    Outcome.DRIVE_AWAY: DRIVE_NOT_CONNECTED,
    Outcome.ANOTHER_DRIVE: ANOTHER_DRIVE,
}

logger = logging.getLogger(__name__)


def _info(app: desktop_app.DesktopApp | None, user: User) -> DesktopAppInfo:
    if app is None:
        return DesktopAppInfo(
            available=False,
            platform=None,
            opens_with=None,
            starts_with_computer=None,
            ask_to_start_with_computer=False,
        )
    return DesktopAppInfo(
        available=True,
        platform=app.platform,
        opens_with=app.opens_with(),
        starts_with_computer=start_with_computer.is_on(app),
        ask_to_start_with_computer=start_with_computer.should_ask(app, user),
    )


def _refusal(outcome: Outcome, photo: Photo) -> APIException:
    if outcome is Outcome.BUSY:
        return Throttled(wait=show_in_folder.LATEST_SECONDS)
    if outcome is Outcome.FILE_MISSING:
        return missing_file(photo)
    if outcome in DRIVE_PROBLEMS:
        code = DRIVE_PROBLEMS[outcome]
        return NotFound(drive_problem_text(code, "photo"), code=code)
    if outcome is Outcome.NOT_READABLE:
        return PermissionDenied(problem_detail(no_access_problem(), "The folder"))
    return Conflict("The folder could not be opened.", code="not_opened")


class DesktopAppView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        description="Whether LibrePhotos runs as the desktop program on the"
        " computer this request comes from, where its user opens it again, and"
        " which file manager shows the files. Never available through a proxy or"
        " from another device.",
        responses=DesktopAppSerializer,
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        app = desktop_app.current() if from_this_computer(request) else None
        return Response(DesktopAppSerializer(_info(app, request_user(request))).data)


class QuitDesktopAppView(APIView):
    authentication_classes = (PasswordCheckedJWTAuthentication,)
    permission_classes = (IsAdminUser, IsFromThisComputer)

    @extend_schema(
        description="**Quit LibrePhotos** in the account menu of the desktop"
        " program. Only for an admin, only with a bearer token, and only from a"
        " browser on the same computer (403 otherwise). 409 job_running while a"
        " job runs, unless force; 409 not_supported outside the desktop program.",
        request=QuitDesktopAppRequest,
        responses={status.HTTP_202_ACCEPTED: DesktopAppSerializer},
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        force = parse_body(request, QuitDesktopAppRequest)["force"]
        app = desktop_app.current()
        if app is None:
            raise Conflict(NOT_SUPPORTED, code="not_supported")
        if not force and running_job() is not None:
            raise Conflict("LibrePhotos is reading photos.", code="job_running")
        answer = Response(
            DesktopAppSerializer(_info(app, request_user(request))).data,
            status=status.HTTP_202_ACCEPTED,
        )
        app.quit()
        return answer


class StartWithComputerView(APIView):
    authentication_classes = (PasswordCheckedJWTAuthentication,)
    permission_classes = (IsAdminUser, IsFromThisComputer)

    @extend_schema(
        description="Whether the desktop program opens by itself when the computer"
        " starts, and the answer to the question asked once. Only for an admin, only"
        " with a bearer token, and only from a browser on the same computer (403"
        " otherwise). 409 not_supported outside the installed desktop program; 503"
        " not_changed when the computer refuses it.",
        request=StartWithComputerRequest,
        responses=DesktopAppSerializer,
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        on = parse_body(request, StartWithComputerRequest)["on"]
        app = desktop_app.current()
        if app is None or app.autostart is None:
            raise Conflict(
                "This LibrePhotos cannot open by itself when the computer starts.",
                code="not_supported",
            )
        try:
            start_with_computer.answer(app.autostart, on)
        except OSError as error:
            logger.warning("Could not change the start with the computer: %r", error)
            raise ServiceUnavailable(
                "This computer did not let LibrePhotos change it.", code="not_changed"
            ) from error
        return Response(DesktopAppSerializer(_info(app, request_user(request))).data)


class ShowInFolderView(APIView):
    authentication_classes = (PasswordCheckedJWTAuthentication,)
    permission_classes = (IsAuthenticated, IsFromThisComputer)
    throttle_classes = (ShowInFolderRateThrottle,)

    @extend_schema(
        description="**Show in Finder** and **Show in File Explorer** of the desktop"
        " program: opens the folder of the photo's original file with the file"
        " selected, together with the photo's other files in that folder. Only for"
        " the photo's owner, with a bearer token, and from a browser on the same"
        " computer (403 otherwise). 202 while the drive has not answered. 404"
        " drive_not_connected, another_drive or file_missing; 403 folder_unreadable or"
        " folder_blocked_by_macos when LibrePhotos may not read the folder; 409"
        " not_in_library, not_opened, or not_supported outside the desktop"
        " program; 429 also while several drives have not answered yet.",
        request=None,
        responses={
            status.HTTP_200_OK: ShownInFolderSerializer,
            status.HTTP_202_ACCEPTED: ShownInFolderSerializer,
        },
    )
    def post(self, request: Request, photo_id: uuid.UUID) -> Response:
        photos = Photo.objects.owned_by(request_user(request)).filter(removed=False)
        photo = get_object_or_404(
            photos.select_related("main_file", "owner"), pk=photo_id
        )
        app = desktop_app.current()
        if app is None:
            raise Conflict(NOT_SUPPORTED, code="not_supported")
        try:
            paths = show_in_folder.files_to_show(photo)
        except show_in_folder.NotInLibraryError as error:
            raise Conflict(NOT_IN_LIBRARY, code="not_in_library") from error
        drives = library_drives(photo.owner)
        outcome = show_in_folder.show(paths, app.show_files, drives)
        if outcome not in (Outcome.SHOWN, Outcome.WAITING):
            raise _refusal(outcome, photo)
        shown = outcome is Outcome.SHOWN
        return Response(
            ShownInFolderSerializer({"shown": shown}).data,
            status=status.HTTP_200_OK if shown else status.HTTP_202_ACCEPTED,
        )
