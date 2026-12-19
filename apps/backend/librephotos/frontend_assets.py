from django.http import HttpRequest, HttpResponseBase
from django.views.static import serve

JAVASCRIPT_CONTENT_TYPE = "text/javascript"
JAVASCRIPT_SUFFIXES = (".js", ".mjs")


def serve_frontend_asset(
    request: HttpRequest, path: str, document_root: str
) -> HttpResponseBase:
    response = serve(request, path, document_root=document_root)
    if response.status_code == 200 and path.lower().endswith(JAVASCRIPT_SUFFIXES):
        response.headers["Content-Type"] = JAVASCRIPT_CONTENT_TYPE
    return response
