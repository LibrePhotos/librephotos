from drf_spectacular.utils import extend_schema
from rest_framework.permissions import IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.directory_watcher.drive_watch import drive_watch
from api.drf.exceptions import Conflict
from api.drf.params import parse_body
from api.photos.drive_switch import JobsRunningError, SwitchRefusedError
from api.runtime.drives import short_name
from api.serializers.photo_drive import PhotoDriveSerializer, UseDriveRequest


def _photo_drive() -> Response:
    return Response(
        {
            "watching": drive_watch.watching,
            "switched_to": short_name(drive_watch.switched),
            "offers": [
                {
                    "path": found.drive.path,
                    "name": short_name(found.drive.path),
                    "another_drive": found.a_copy,
                    "photos_not_there": found.missing,
                }
                for offered in list(drive_watch.offers.values())
                for found in offered
            ],
        }
    )


class PhotoDriveView(APIView):
    permission_classes = (IsAdminUser,)

    @extend_schema(responses=PhotoDriveSerializer)
    def get(self, request: Request) -> Response:
        return _photo_drive()

    @extend_schema(request=UseDriveRequest, responses=PhotoDriveSerializer)
    def post(self, request: Request) -> Response:
        path = parse_body(request, UseDriveRequest)["path"]
        try:
            drive_watch.accept(path)
        except JobsRunningError as error:
            raise Conflict(
                "LibrePhotos is still working on your photos. Try again when it is"
                " done.",
                code="job_running",
            ) from error
        except SwitchRefusedError as error:
            raise Conflict(
                "LibrePhotos could not use this drive. Nothing was changed.",
                code="drive_not_used",
            ) from error
        return _photo_drive()

    @extend_schema(request=None, responses=PhotoDriveSerializer)
    def delete(self, request: Request) -> Response:
        drive_watch.dismiss()
        return _photo_drive()
