import sys

from django.conf import settings
from django.http import HttpRequest, HttpResponseBase
from django.views.static import serve

JAVASCRIPT_CONTENT_TYPE = "text/javascript"
JAVASCRIPT_SUFFIXES = (".js", ".mjs")


def windows_standalone() -> bool:
    if sys.platform != "win32" or getattr(settings, "INSTALL_TYPE", "") != "windows":
        return False
    from librephotos.standalone import standalone_executable

    return standalone_executable() is not None


def serve_frontend_asset(
    request: HttpRequest, path: str, document_root: str
) -> HttpResponseBase:
    response = serve(request, path, document_root=document_root)
    if (
        response.status_code == 200
        and path.endswith(JAVASCRIPT_SUFFIXES)
        and windows_standalone()
    ):
        response.headers["Content-Type"] = JAVASCRIPT_CONTENT_TYPE
    return response
