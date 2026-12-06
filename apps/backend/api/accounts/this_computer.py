from ipaddress import ip_address
from urllib.parse import urlsplit

from django.conf import settings
from rest_framework import permissions
from rest_framework.request import Request
from rest_framework.views import APIView

FORWARDING_HEADERS = (
    "HTTP_FORWARDED",
    "HTTP_VIA",
    "HTTP_X_FORWARDED_FOR",
    "HTTP_X_FORWARDED_HOST",
    "HTTP_X_FORWARDED_PROTO",
    "HTTP_X_REAL_IP",
    "HTTP_CF_CONNECTING_IP",
    "HTTP_TAILSCALE_USER_LOGIN",
)
LOCALHOST = "localhost"
SAME_ORIGIN = "same-origin"


def _is_loopback(address: str | None) -> bool:
    if address is None:
        return False
    try:
        return ip_address(address).is_loopback
    except ValueError:
        return False


def _names_this_computer(netloc: str) -> bool:
    try:
        name = urlsplit(f"//{netloc}").hostname
    except ValueError:
        return False
    return name == LOCALHOST or _is_loopback(name)


def _netloc(origin: str) -> str | None:
    try:
        return urlsplit(origin).netloc
    except ValueError:
        return None


def _from_our_own_page(request: Request, host: str) -> bool:
    origin = request.META.get("HTTP_ORIGIN")
    if origin is not None and _netloc(origin) != host:
        return False
    return request.META.get("HTTP_SEC_FETCH_SITE", SAME_ORIGIN) == SAME_ORIGIN


def from_this_computer(request: Request) -> bool:
    host = request.META.get("HTTP_HOST", "")
    return (
        not settings.DEMO_SITE
        and _is_loopback(request.META.get("REMOTE_ADDR"))
        and not any(name in request.META for name in FORWARDING_HEADERS)
        and _names_this_computer(host)
        and _from_our_own_page(request, host)
    )


class IsFromThisComputer(permissions.BasePermission):
    message = "Only a browser on the computer that runs LibrePhotos can do this."
    code = "not_this_computer"

    def has_permission(self, request: Request, view: APIView) -> bool:
        return from_this_computer(request)
