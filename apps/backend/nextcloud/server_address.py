"""Decide whether a user's Nextcloud server address may be contacted.

The Nextcloud server address is typed in by the user, and the backend is the
one that connects to it. Without a check, any user could make the backend send
requests to places only the backend can reach: its own services on localhost,
or the cloud provider's metadata endpoint on a link-local address.

``validate_server_address`` resolves the host name and looks at every address
it resolves to, so a DNS name cannot smuggle in an address a literal IP would
have been refused for. The address is parsed twice: once the way Python's
``urlparse`` reads it and once the way urllib3 (which ``requests`` and so
the Nextcloud client connect through) reads it. The two disagree on some addresses, for
example ``http://127.0.0.1:8163\\@8.8.8.8/`` is 8.8.8.8 to ``urlparse`` but
127.0.0.1 to urllib3, so both hosts are checked and an address they do not
agree on is refused. Loopback, link-local, multicast, unspecified and
reserved addresses are always refused. Private network addresses (RFC 1918,
IPv6 unique local, the 100.64.0.0/10 shared space Tailscale uses, Docker's
networks) are allowed by default, because a Nextcloud on the same LAN or in the
same Compose project is how most people run it; ``NEXTCLOUD_ALLOW_PRIVATE_ADDRESSES``
turns that off for instances whose users should not reach the local network.

The check runs before the connection is made, so it does not pin the address:
a DNS answer that changes between the check and the connection is not caught.
Redirects are checked hop by hop on the session ``guarded_session`` builds,
the only session ``GuardedClient`` (``nextcloud.webdav.NextcloudClient``)
ever sends through.

``guarded_session`` also decides what the server's TLS certificate is checked
against: the public certificate authorities, or the file ``NEXTCLOUD_CA_BUNDLE``
names, for a Nextcloud with a self-signed certificate or one from a private CA
(#539). Certificate checking itself cannot be switched off.
"""

from __future__ import annotations

import ipaddress
import logging
import os
import socket
import ssl
from typing import TYPE_CHECKING, Any
from urllib.parse import urljoin, urlparse

import requests
from django.conf import settings
from urllib3.exceptions import LocationParseError
from urllib3.util import parse_url

from api.models.encrypted_fields import UndecryptableText
from nextcloud.webdav import NextcloudClient, UnexpectedHostError, has_dot_segment

if TYPE_CHECKING:
    from api.models.user import User

_ALLOWED_SCHEMES = {"http", "https"}
_NAT64 = ipaddress.ip_network("64:ff9b::/96")
# 0.0.0.0/8 is "this network"; Linux connects 0.0.0.0 to the local host.
_THIS_NETWORK = ipaddress.ip_network("0.0.0.0/8")

_IPAddress = ipaddress.IPv4Address | ipaddress.IPv6Address

logger = logging.getLogger(__name__)


class CABundleError(ValueError):
    """``NEXTCLOUD_CA_BUNDLE`` is set but names no usable certificate file."""


class UnsafeServerAddress(ValueError):
    """The Nextcloud server address must not be contacted."""


class AppPasswordUndecryptable(ValueError):
    pass


def private_addresses_allowed() -> bool:
    return bool(getattr(settings, "NEXTCLOUD_ALLOW_PRIVATE_ADDRESSES", True))


def _embedded_ipv4(addr: _IPAddress) -> ipaddress.IPv4Address | None:
    """Return the IPv4 address an IPv6 address carries, if it carries one."""
    if not isinstance(addr, ipaddress.IPv6Address):
        return None
    if addr.ipv4_mapped is not None:
        return addr.ipv4_mapped
    if addr.sixtofour is not None:
        return addr.sixtofour
    if addr in _NAT64:
        return ipaddress.IPv4Address(int(addr) & 0xFFFFFFFF)
    return None


def _refusal(addr: _IPAddress, allow_private: bool) -> str | None:
    """Name the kind of address ``addr`` is if it must be refused, else None."""
    addr = _embedded_ipv4(addr) or addr
    if addr.is_unspecified or (addr.version == 4 and addr in _THIS_NETWORK):
        return "an unspecified"
    if addr.is_loopback:
        return "a loopback"
    if addr.is_link_local:
        return "a link-local"
    if addr.is_multicast:
        return "a multicast"
    if addr.is_reserved:
        return "a reserved"
    if not addr.is_global and not allow_private:
        return "a private network"
    return None


def _resolve(host: str, port: int) -> list[_IPAddress]:
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError) as e:
        raise UnsafeServerAddress(
            f"The Nextcloud server address could not be resolved: {host}"
        ) from e
    addresses: list[_IPAddress] = []
    for info in infos:
        try:
            addresses.append(ipaddress.ip_address(info[4][0]))
        except ValueError:
            continue
    if not addresses:
        raise UnsafeServerAddress(
            f"The Nextcloud server address could not be resolved: {host}"
        )
    return addresses


def _default_port(scheme: str) -> int:
    return 443 if scheme == "https" else 80


def _host_key(host: str) -> str:
    """``host`` as both parsers would write it, for comparing the two."""
    host = host.strip("[]").lower()
    try:
        return host.encode("idna").decode("ascii")
    except UnicodeError:
        return host


def _check_host(host: str, port: int, allow_private: bool) -> None:
    for addr in _resolve(host, port):
        kind = _refusal(addr, allow_private)
        if kind:
            hint = (
                " An administrator can allow it with "
                "NEXTCLOUD_ALLOW_PRIVATE_ADDRESSES=true."
                if kind == "a private network"
                else ""
            )
            raise UnsafeServerAddress(
                f"The Nextcloud server address points to {kind} address, which "
                f"LibrePhotos does not connect to.{hint}"
            )


def validate_server_address(url: str) -> None:
    """Raise ``UnsafeServerAddress`` unless ``url`` may be stored and contacted.

    A server address is a scheme, a host and an optional path: a query, a
    fragment or parameters (``?``, ``#``, ``;``) are refused, so every URL the
    client builds from it stays on its host, and so is a ``.`` or ``..``
    folder in the path, which would send the requests to another path than
    the one the client reads the answers against.
    """
    url = (url or "").strip()
    if not url:
        raise UnsafeServerAddress("No Nextcloud server address is set.")
    if any(mark in url for mark in "?#;"):
        raise UnsafeServerAddress(
            "The Nextcloud server address has to be a plain address such as "
            "https://cloud.example.com/nextcloud, without ?, # or ;."
        )
    _check_destination(url)
    if has_dot_segment(url):
        raise UnsafeServerAddress(
            "The Nextcloud server address has to be a plain address such as "
            "https://cloud.example.com/nextcloud, without . or .. folders."
        )


def _check_destination(url: str) -> None:
    """Raise ``UnsafeServerAddress`` unless the host ``url`` names may be contacted."""
    try:
        parsed = urlparse(url)
        port = parsed.port
        # The host requests will actually connect to.
        dialed = parse_url(url)
    except (ValueError, LocationParseError) as e:
        raise UnsafeServerAddress("The Nextcloud server address is not a URL.") from e
    scheme = parsed.scheme.lower()
    if scheme not in _ALLOWED_SCHEMES or (dialed.scheme or "") != scheme:
        raise UnsafeServerAddress(
            "The Nextcloud server address has to start with http:// or https://."
        )
    host = parsed.hostname
    dialed_host = (dialed.host or "").strip("[]")
    if not host or not dialed_host:
        raise UnsafeServerAddress("The Nextcloud server address has no host name.")
    port = port or _default_port(scheme)
    dialed_port = dialed.port or _default_port(scheme)

    allow_private = private_addresses_allowed()
    _check_host(host, port, allow_private)
    if (_host_key(dialed_host), dialed_port) != (_host_key(host), port):
        _check_host(dialed_host, dialed_port, allow_private)
        raise UnsafeServerAddress(
            "The Nextcloud server address is ambiguous: it can be read as more "
            "than one host. Remove any backslashes, spaces or '@' from it."
        )


def is_safe_server_address(url: str) -> bool:
    try:
        validate_server_address(url)
    except UnsafeServerAddress:
        return False
    return True


def certificate_check() -> bool | str:
    """What ``requests`` checks the Nextcloud server's certificate against.

    ``True`` (the public certificate authorities) unless ``NEXTCLOUD_CA_BUNDLE``
    is set; then the path of that file, which must hold PEM certificates. The
    file is loaded here, on every connection, so a missing or broken file gives
    a clear error instead of a certificate failure, and fixing it needs no
    restart. Raises ``CABundleError``.
    """
    bundle = str(getattr(settings, "NEXTCLOUD_CA_BUNDLE", "") or "").strip()
    if not bundle:
        return True
    if not os.path.isfile(bundle):
        logger.warning("NEXTCLOUD_CA_BUNDLE does not name a file")
        raise CABundleError(
            "The certificate file NEXTCLOUD_CA_BUNDLE names does not exist. "
            "Ask the administrator to check the path and how the file is "
            "mounted into the container."
        )
    try:
        ssl.create_default_context(cafile=bundle)
    except (OSError, ValueError) as e:
        logger.warning("NEXTCLOUD_CA_BUNDLE cannot be loaded: %s", type(e).__name__)
        raise CABundleError(
            "The certificate file NEXTCLOUD_CA_BUNDLE names cannot be read as "
            "PEM certificates. Ask the administrator to check it."
        ) from e
    return bundle


def _refuse_unsafe_redirect(
    response: requests.Response, *args: Any, **kwargs: Any
) -> requests.Response:
    # Every hop gets the full check, including the urlparse/urllib3 comparison.
    if response.is_redirect:
        try:
            target = urljoin(response.url, response.headers["location"])
        except ValueError as e:
            # Newer Pythons validate bracketed hosts while splitting, so a
            # Location such as "http://[::1]:80\@host/" raises here instead
            # of reaching the check. Refuse it the same way.
            raise UnsafeServerAddress(
                "The Nextcloud server address is not a URL."
            ) from e
        # A redirect target may carry a query; its host gets the full check.
        _check_destination(target)
    return response


def guarded_session() -> requests.Session:
    """The session every Nextcloud request goes through.

    Its TLS check is ``certificate_check()`` (raises ``CABundleError``), and
    every redirect hop passes ``validate_server_address`` before it is
    followed. The client sets its credentials on it and a timeout on every
    request.
    """
    session = requests.Session()
    session.verify = certificate_check()
    session.hooks["response"].append(_refuse_unsafe_redirect)
    return session


def check_app_password(user: User) -> None:
    if isinstance(user.nextcloud_app_password, UndecryptableText):
        raise AppPasswordUndecryptable(
            "The stored Nextcloud app password no longer decrypts (SECRET_KEY "
            "changed); enter it again in the settings."
        )


class GuardedClient(NextcloudClient):
    """The Nextcloud client on a ``guarded_session``; nothing can swap it."""

    def __init__(self, url: str) -> None:
        super().__init__(url, guarded_session())

    def _checked(self, url: str) -> str:
        try:
            return super()._checked(url)
        except UnexpectedHostError as error:
            raise UnsafeServerAddress(str(error)) from error


def connect(user: User) -> NextcloudClient:
    """Log in to ``user``'s Nextcloud after checking the server address.

    Raises ``UnsafeServerAddress`` or ``CABundleError`` before connecting.
    """
    check_app_password(user)
    address = (user.nextcloud_server_address or "").strip()
    validate_server_address(address)
    nc = GuardedClient(address)
    nc.login(user.nextcloud_username, user.nextcloud_app_password)
    return nc
