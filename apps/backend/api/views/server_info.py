"""What the server can say about itself: storage, API help and build tag."""

import functools
import os
from typing import Any

from django.conf import settings
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.drf.request_user import request_user
from api.models import User
from api.runtime import binaries
from api.serializers.server import (
    ApiHelpSerializer,
    ImageTagSerializer,
    StorageStatsSerializer,
)


def _measured_folder(user: User) -> str:
    library = user.scan_directory
    if settings.LIBRARY_ON_ANY_DRIVE and library and os.path.isdir(library):
        return library
    if not os.path.isdir(settings.DATA_ROOT):
        return settings.BASE_DATA
    return settings.DATA_ROOT


class StorageStatsView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(responses=StorageStatsSerializer)
    def get(self, request: Request, format: str | None = None) -> Response:
        import shutil

        total_storage, used_storage, free_storage = shutil.disk_usage(
            _measured_folder(request_user(request))
        )
        return Response(
            {
                "total_storage": total_storage,
                "used_storage": used_storage,
                "free_storage": free_storage,
            }
        )


class ApiHelpView(APIView):
    permission_classes = (AllowAny,)

    @extend_schema(responses=ApiHelpSerializer)
    def get(self, request: Request, format: str | None = None) -> Response:
        base = ""
        try:
            base = request.build_absolute_uri("/").rstrip("/")
        except Exception:
            base = ""

        data: dict[str, Any] = {
            "about": "LibrePhotos API Help",
            "authentication": {
                "default_authentication_classes": [
                    "api.accounts.authentication.PasswordCheckedJWTAuthentication",
                    "api.accounts.authentication.ThrottledBasicAuthentication",
                ],
                "jwt": {
                    "obtain": f"{base}/api/auth/token/obtain/",
                    "refresh": f"{base}/api/auth/token/refresh/",
                    "how_to": "POST username and password as JSON to obtain, then send Authorization: Bearer <access_token> or rely on 'jwt' cookie set by obtain/refresh endpoints.",
                },
                "basic": {
                    "how_to": "Send Authorization: Basic base64(username:password).",
                },
            },
            "useful_endpoints": {
                "api_root": f"{base}/",  # browsable API may be disabled when serving frontend
                "help": f"{base}/api/help",
                "photos": f"{base}/api/photos/",
                "search": f"{base}/api/photos/searchlist/",
            },
            "documentation": {
                "api_authentication": "https://docs.librephotos.com/docs/user-guide/api-authentication",
            },
            "examples": {
                "obtain_token_curl": (
                    "curl -X POST \"{base}/api/auth/token/obtain/\" -H 'Content-Type: application/json' "
                    "-d '{"
                    "username"
                    ": "
                    "myuser"
                    ", "
                    "password"
                    ": "
                    "mypassword"
                    "}'"
                ),
                "call_api_with_bearer": (
                    "curl -H 'Authorization: Bearer <access_token>' \"{base}/api/photos/\""
                ),
                "call_api_with_basic": (
                    'curl -u myuser:mypassword "{base}/api/photos/"'
                ),
            },
        }

        # Add schema links in DEBUG mode if available
        if settings.DEBUG:
            data.setdefault("useful_endpoints", {}).update(
                {
                    "openapi_schema": f"{base}/api/schema",
                    "swagger_ui": f"{base}/api/swagger",
                    "redoc": f"{base}/api/redoc",
                }
            )

        return Response(data)


@functools.lru_cache(maxsize=1)
def read_git_hash() -> str:
    """The commit this backend was built from.

    The images are built without ``.git``, so ``GIT_HASH`` (a build argument of
    the backend Dockerfiles) is the answer there. A source checkout falls back
    to asking git. ``-c safe.directory=...`` covers the case the old code
    papered over with ``git config --global --add safe.directory /code`` on
    every request - a checkout owned by another user - but only for this one
    command, instead of appending another line to the global git config each
    time. Cached for the life of the process: the answer cannot change under it.
    """
    git_hash = settings.GIT_HASH.strip()
    if git_hash:
        return git_hash
    backend_root = os.path.dirname(str(settings.BASE_DIR))
    fallback = settings.IMAGE_TAG or "unknown"
    if not binaries.available("git"):
        return fallback
    try:
        completed = binaries.run_tool(
            "git",
            [
                "-C",
                backend_root,
                "-c",
                f"safe.directory={backend_root}",
                "rev-parse",
                "--short",
                "HEAD",
            ],
            # git answers at once; this runs in a request.
            timeout=5,
            check=False,
            text=True,
        )
    except binaries.ToolError:
        return fallback
    # Not a checkout (a source tarball): git exits non-zero.
    git_hash = completed.stdout.strip() if completed.returncode == 0 else ""
    return git_hash or fallback


class ImageTagView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(responses=ImageTagSerializer)
    def get(self, request: Request, format: str | None = None) -> Response:
        return Response({"image_tag": settings.IMAGE_TAG, "git_hash": read_git_hash()})
