"""The OIDC/SSO -> JWT bridge, plus the login-screen discovery endpoint.

LibrePhotos authenticates with simplejwt, not Django sessions. allauth runs the
OIDC redirect/callback dance and, on success, establishes a short-lived Django
session and redirects to ``LOGIN_REDIRECT_URL`` (this module's ``sso_finish``).
``sso_finish`` mints the *same* access/refresh pair the password login issues,
sets the cookies the SPA reads on boot, and redirects into the app — so an SSO
login is indistinguishable from a password login everywhere downstream.
"""

import logging

import requests
from allauth.socialaccount.models import SocialApp
from allauth.socialaccount.providers.oauth2.views import (
    OAuth2CallbackView,
    OAuth2LoginView,
)
from allauth.socialaccount.providers.openid_connect.provider import (
    OpenIDConnectProvider,
)
from allauth.socialaccount.providers.openid_connect.views import (
    OpenIDConnectOAuth2Adapter,
)
from constance import config as site_config
from django.contrib.auth import logout as django_logout
from django.contrib.auth.decorators import login_not_required
from django.http import Http404, HttpRequest, HttpResponseBase, HttpResponseRedirect
from django.urls import NoReverseMatch, reverse
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.cookies import set_auth_cookies
from api.accounts.mobile_sso import (
    MobileFlow,
    app_redirect,
    error_to_app,
    forget_flow,
    issue_code,
    pending_flow,
    redeem_code,
    remember_flow,
)
from api.accounts.public_url import is_internal_base_url, public_base_url
from api.accounts.throttling import AuthRateThrottle
from api.accounts.tokens import session_token_for
from api.drf.params import parse_body, parse_query
from api.models.user import User
from api.serializers.own_computer import SessionTokensSerializer
from api.serializers.sso import (
    MobileSSOStartQuery,
    MobileSSOTokenRequest,
    SSOConfigSerializer,
)

logger = logging.getLogger(__name__)


class LibrePhotosOIDCAdapter(OpenIDConnectOAuth2Adapter):
    """Builds the OAuth ``redirect_uri`` from the configured public URL.

    allauth derives the callback from ``request.build_absolute_uri()``, which
    behind the standard proxy resolves to ``http://backend/...`` — the browser
    cannot follow that, and the IdP would reject it as an unregistered redirect
    URI. The public origin has to come from configuration instead; see
    api/accounts/public_url.py for why the request cannot tell us.

    The value must also be byte-identical between the authorize request and the
    later token exchange, which a configured constant guarantees and a
    request-derived one does not (a user reaching the same install by LAN IP and
    by domain would otherwise produce a mismatch).
    """

    def get_callback_url(self, request: HttpRequest, app: SocialApp) -> str:
        base = public_base_url(request)
        path = reverse(
            "openid_connect_callback", kwargs={"provider_id": self.provider_id}
        )
        return f"{base}{path}"


OpenIDConnectProvider.oauth2_adapter_class = LibrePhotosOIDCAdapter


def _oidc_view(
    view_class: type[OAuth2LoginView] | type[OAuth2CallbackView],
    request: HttpRequest,
    provider_id: str,
) -> HttpResponseBase:
    """Run one of allauth's OAuth2 views against our adapter subclass.

    allauth's own ``oidc/<id>/login/`` and ``.../callback/`` views hardcode the
    stock adapter, so we serve those two paths ourselves to substitute ours.
    Everything else about the flow is unchanged allauth.

    Both paths are gated on OIDC_ENABLED so that the flag is an actual off switch
    and not merely a hidden button: an admin turning SSO off (say, because the
    IdP was compromised) must stop these endpoints working, not just stop
    advertising them. 404 rather than an error page — when SSO is off, this
    genuinely is not a thing the server does.
    """
    if not site_config.OIDC_ENABLED:
        raise Http404
    try:
        view = view_class.adapter_view(LibrePhotosOIDCAdapter(request, provider_id))
        return view(request)
    except SocialApp.DoesNotExist:
        # Raised when the URL names a provider_id no SocialApp defines — and note
        # it surfaces from the view's dispatch, not from building the adapter, so
        # the call has to be inside the try (allauth's own view wraps only the
        # construction and lets this escape as a 500).
        raise Http404
    except (requests.ConnectionError, requests.Timeout) as error:
        logger.warning(
            "SSO provider %s could not be reached: %s",
            provider_id,
            error,
        )
        return HttpResponseRedirect("/login?sso_error=provider_unreachable")
    except requests.RequestException as error:
        logger.warning(
            "SSO provider %s answered its discovery request with an error: %s",
            provider_id,
            error,
        )
        return HttpResponseRedirect("/login?sso_error=provider_error")


@login_not_required
def oidc_login(request: HttpRequest, provider_id: str) -> HttpResponseBase:
    """Start the OIDC redirect, refusing early if we have no public URL to give.

    Without this guard allauth would happily send the browser to the IdP with
    ``redirect_uri=http://backend/...``, and the user would land on an opaque
    provider-side error instead of something that names the actual problem.
    """
    forget_flow(request.session)
    if site_config.OIDC_ENABLED and is_internal_base_url(public_base_url(request)):
        return HttpResponseRedirect("/login?sso_error=public_url_not_configured")
    return _oidc_view(OAuth2LoginView, request, provider_id)


@login_not_required
def oidc_callback(request: HttpRequest, provider_id: str) -> HttpResponseBase:
    response = _oidc_view(OAuth2CallbackView, request, provider_id)
    return error_to_app(request.session, response)


def _mint_jwt_for(user: User, renewable: bool = False) -> tuple[str, str]:
    refresh = session_token_for(user, renewable=renewable)
    return str(refresh.access_token), str(refresh)


def sso_finish(request: HttpRequest) -> HttpResponseRedirect:
    """allauth's post-login landing: mint the JWT and hand off to the SPA."""
    user = request.user
    flow = pending_flow(request.session)
    if not isinstance(user, User) or not user.is_authenticated:
        forget_flow(request.session)
        if flow is not None:
            return app_redirect(flow, sso_error="not_authenticated")
        return HttpResponseRedirect("/login?sso_error=not_authenticated")
    if flow is not None:
        code = issue_code(user, flow)
        django_logout(request)
        return app_redirect(flow, code=code)

    access, refresh = _mint_jwt_for(user)

    # The Django session was only a vehicle for the allauth handshake; the app
    # runs on JWT, so drop it to avoid leaving a second, session-based auth path.
    django_logout(request)

    response = HttpResponseRedirect("/")
    # The web boots from the access/refresh cookies (via react-cookie); the
    # media requests use jwt. Flags: api/accounts/cookies.py.
    set_auth_cookies(response, request, access=access, refresh=refresh)
    return response


class SSOConfigView(APIView):
    """Public: tells the login screen whether to show the SSO button and where
    it should point. Returns nothing sensitive — only enabled providers' display
    names and their allauth login URLs."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    @extend_schema(responses=SSOConfigSerializer)
    def get(self, request: Request) -> Response:
        from allauth.socialaccount.models import SocialApp

        enabled = bool(site_config.OIDC_ENABLED)
        providers: list[dict[str, str]] = []
        if enabled:
            # Only apps attached to this site: allauth looks them up per site
            # (SocialApp.objects.on_site), so any other one would 404 on click.
            apps = SocialApp.objects.on_site(request._request).filter(
                provider="openid_connect"
            )
            for app in apps:
                provider_id = app.provider_id or app.client_id
                try:
                    login_url = reverse(
                        "openid_connect_login",
                        kwargs={"provider_id": provider_id},
                    )
                except NoReverseMatch:
                    # A misconfigured SocialApp shouldn't break the login screen.
                    logger.warning(
                        "SSO provider %s has no login URL; check its provider id",
                        provider_id,
                    )
                    continue
                providers.append(
                    {"id": provider_id, "name": app.name, "login_url": login_url}
                )

        return Response(
            {
                "enabled": enabled and len(providers) > 0,
                "label": site_config.OIDC_BUTTON_LABEL,
                "providers": providers,
            }
        )


class MobileSSOStartView(APIView):
    permission_classes = (AllowAny,)
    authentication_classes = ()

    @extend_schema(
        description="Starts single sign-on for the mobile app in its in-app browser."
        " After the provider, the browser goes to redirect_uri with a one-time code"
        " (or sso_error) that only the holder of the code_verifier can exchange.",
        parameters=[MobileSSOStartQuery],
        responses={302: None},
    )
    def get(self, request: Request, provider_id: str) -> HttpResponseBase:
        if not site_config.OIDC_ENABLED:
            raise Http404
        query = parse_query(request, MobileSSOStartQuery)
        session = request._request.session
        flow = MobileFlow(query["redirect_uri"], query["code_challenge"])
        if is_internal_base_url(public_base_url(request._request)):
            return app_redirect(flow, sso_error="public_url_not_configured")
        remember_flow(session, flow.redirect_uri, flow.challenge)
        response = _oidc_view(OAuth2LoginView, request._request, provider_id)
        return error_to_app(session, response)


class MobileSSOTokenView(APIView):
    permission_classes = (AllowAny,)
    authentication_classes = ()
    throttle_classes = (AuthRateThrottle,)

    @extend_schema(
        description="Exchanges the one-time code of a mobile single sign-on for a"
        " session. Each code works once, for two minutes, with its code_verifier;"
        " 400 invalid_code otherwise.",
        request=MobileSSOTokenRequest,
        responses=SessionTokensSerializer,
    )
    def post(self, request: Request) -> Response:
        body = parse_body(request, MobileSSOTokenRequest)
        user = redeem_code(body["code"], body["code_verifier"])
        if user is None:
            raise ValidationError(
                {"code": "This sign-in code is not valid."}, code="invalid_code"
            )
        access, refresh = _mint_jwt_for(user, renewable=bool(body.get("renewable")))
        return Response({"refresh": refresh, "access": access})
