from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.authentication import PasswordCheckedJWTAuthentication
from api.accounts.this_computer import IsFromThisComputer, from_this_computer
from api.drf.exceptions import Conflict
from api.drf.params import parse_body
from api.runtime import desktop_app
from api.serializers.desktop_app import (
    DesktopAppInfo,
    DesktopAppSerializer,
    QuitDesktopAppRequest,
)
from api.updates.install import running_job


def _info(app: desktop_app.DesktopApp | None) -> DesktopAppInfo:
    if app is None:
        return DesktopAppInfo(available=False, platform=None, opens_with=None)
    return DesktopAppInfo(
        available=True, platform=app.platform, opens_with=app.opens_with()
    )


class DesktopAppView(APIView):
    permission_classes = (IsAdminUser,)

    @extend_schema(
        description="Whether LibrePhotos runs as the desktop program on the"
        " computer this request comes from, and where its user opens it again."
        " Admins only; never available through a proxy or from another device.",
        responses=DesktopAppSerializer,
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        app = desktop_app.current() if from_this_computer(request) else None
        return Response(DesktopAppSerializer(_info(app)).data)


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
            raise Conflict(
                "This LibrePhotos is not the desktop program.", code="not_supported"
            )
        if not force and running_job() is not None:
            raise Conflict("LibrePhotos is reading photos.", code="job_running")
        answer = Response(
            DesktopAppSerializer(_info(app)).data, status=status.HTTP_202_ACCEPTED
        )
        app.quit()
        return answer
