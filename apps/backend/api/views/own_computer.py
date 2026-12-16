from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, BasePermission, IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.asking import asks_each_time
from api.accounts.authentication import PasswordCheckedJWTAuthentication
from api.accounts.cookies import set_auth_cookies
from api.accounts.own_computer import (
    ask_each_time,
    asks,
    enter,
    entry,
    keep_to_this_computer,
    let_others_in,
    open_password_window,
    open_window,
    program_here,
)
from api.accounts.permissions import IsSuperUser
from api.accounts.sessions import renew_session
from api.accounts.this_computer import IsFromThisComputer
from api.accounts.throttling import AuthRateThrottle, OwnWindowRateThrottle
from api.accounts.tokens import (
    remember_me_days,
    remembered_max_age,
    session_token_for,
    sign_in_of,
)
from api.drf.exceptions import Conflict
from api.drf.params import parse_body
from api.drf.request_user import request_user
from api.runtime import own_computer
from api.runtime.own_computer import OwnComputer
from api.serializers.own_computer import (
    AskingRequest,
    DevicesInfo,
    DevicesRequest,
    DevicesSerializer,
    EnterRequest,
    OpenedWindowSerializer,
    OpenWindowRequest,
    OwnComputerSerializer,
    SessionTokensSerializer,
)


def _program_or_refuse(request: Request) -> OwnComputer:
    own = program_here(request)
    if own is None:
        raise Conflict(
            "This LibrePhotos is not the Windows, Mac or Linux program.",
            code="not_supported",
        )
    return own


class OwnComputerView(APIView):
    permission_classes = (AllowAny,)

    @extend_schema(
        description="What the sign-in page offers on the computer that runs the"
        " Windows, Mac or Linux program.",
        responses=OwnComputerSerializer,
    )
    def get(self, request: Request) -> Response:
        return Response(
            {
                "here": program_here(request) is not None,
                "entry": entry(request),
                "asks": asks(request),
            }
        )


class OpenWindowView(APIView):
    authentication_classes = ()
    permission_classes = (IsFromThisComputer,)
    throttle_classes = (OwnWindowRateThrottle,)

    @extend_schema(
        description="The program opens a window in the browser of the person whose"
        " desktop it runs on. The answer holds nothing to sign in with. Before the"
        " window for a new password, Windows or the Mac asks that person who they"
        " are, and the answer comes after that. 403 not_this_computer for every"
        " other device, proxy or website.",
        request=OpenWindowRequest,
        responses=OpenedWindowSerializer,
    )
    def post(self, request: Request) -> Response:
        own = _program_or_refuse(request)
        page = parse_body(request, OpenWindowRequest)["page"]
        answer = open_password_window(own) if page == "password" else open_window(own)
        return Response({"answer": answer})


class EnterView(APIView):
    authentication_classes = ()
    permission_classes = (IsFromThisComputer,)
    throttle_classes = (AuthRateThrottle,)

    @extend_schema(
        description="A sign-in for the window the program opened: only with its key,"
        " once, on the same computer, while no other device can connect and the only"
        " account has no password. 403 key_refused otherwise. With ask_each_time,"
        " Windows or the Mac asks who it is first (409 not_confirmed, cannot_ask or"
        " already_asking), and the sign-in ends after 15 minutes without a request"
        " and with the program.",
        request=EnterRequest,
        responses=SessionTokensSerializer,
    )
    def post(self, request: Request) -> Response:
        owner = enter(request, parse_body(request, EnterRequest)["key"])
        if owner is None:
            raise PermissionDenied("This window cannot sign in.", code="key_refused")
        remember = remember_me_days() > 0 and not asks_each_time(owner)
        refresh = session_token_for(owner, remember=remember)
        _program_or_refuse(request).presence.begin(sign_in_of(refresh))
        access = str(refresh.access_token)
        response = Response({"refresh": str(refresh), "access": access})
        set_auth_cookies(
            response, request, access=access, max_age=remembered_max_age(access)
        )
        return response


class AskingView(APIView):
    authentication_classes = (PasswordCheckedJWTAuthentication,)
    permission_classes = (IsAdminUser, IsSuperUser, IsFromThisComputer)

    @extend_schema(
        description="Whether Windows or the Mac asks who it is each time LibrePhotos"
        " opens, for the only account while it has no password (409 has_password)."
        " It asks once before either change: 409 not_confirmed, cannot_ask or"
        " already_asking change nothing.",
        request=AskingRequest,
        responses={204: None},
    )
    def post(self, request: Request) -> Response:
        own = _program_or_refuse(request)
        wanted = parse_body(request, AskingRequest)["ask"]
        ask_each_time(own, request_user(request), sign_in_of(request.auth), wanted)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _devices(request: Request) -> DevicesInfo:
    own = own_computer.current()
    devices = own.other_devices if own is not None else None
    address = None
    if own is None:
        state = "server"
    elif devices is None:
        state = "given"
        address = own.home_address()
    elif devices.is_open:
        state = "home_network"
        address = own.home_address()
    else:
        state = "this_computer"
    return DevicesInfo(
        state=state,
        can_change=program_here(request) is not None and devices is not None,
        address=address,
        needs_password=not request_user(request).has_usable_password(),
    )


class OtherDevicesView(APIView):
    authentication_classes = (PasswordCheckedJWTAuthentication,)

    def get_permissions(self) -> list[BasePermission]:
        if self.request.method == "POST":
            return [IsAdminUser(), IsSuperUser(), IsFromThisComputer()]
        return [IsAdminUser(), IsSuperUser()]

    @extend_schema(
        description="Whether other devices in the home network can connect to the"
        " Windows, Mac or Linux program.",
        responses=DevicesSerializer,
    )
    def get(self, request: Request) -> Response:
        return Response(_devices(request))

    @extend_schema(
        description="Let other devices connect, or only this computer again. Only"
        " on the computer that runs LibrePhotos (403 not_this_computer). The"
        " password is stored before the address opens; 409 password_first without"
        " one, 409 address_given when the program was started with --host. When the"
        " address is not free, the state stays this_computer.",
        request=DevicesRequest,
        responses=DevicesSerializer,
    )
    def post(self, request: Request) -> Response:
        own = _program_or_refuse(request)
        body = parse_body(request, DevicesRequest)
        user = request_user(request)
        changed = False
        if body["allow"]:
            changed = let_others_in(own, user, body["password"])
        else:
            keep_to_this_computer(own)
        response = Response(_devices(request))
        if changed:
            renew_session(request, response, user)
        return response
