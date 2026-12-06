import logging

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.http import HttpRequest
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from api.accounts.own_computer import resets_in_window
from api.accounts.public_url import trusted_public_base_url
from api.accounts.sessions import save_user_fields, set_new_password
from api.accounts.throttling import AuthRateThrottle
from api.drf.params import parse_body
from api.models.user import User as AppUser
from api.serializers.user import (
    PasswordResetConfirmRequest,
    PasswordResetDoneSerializer,
    PasswordResetRequest,
    PasswordResetResponseSerializer,
)

logger = logging.getLogger(__name__)

User = get_user_model()


class PasswordResetView(APIView):
    """Request a password-reset email.

    Always responds 200 regardless of whether the address matches a user, so
    the endpoint cannot be used to enumerate registered email addresses.
    """

    permission_classes = (AllowAny,)
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "password_reset"

    @extend_schema(
        request=PasswordResetRequest, responses=PasswordResetResponseSerializer
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        email = parse_body(request, PasswordResetRequest)["email"]
        if email:
            user = User.objects.filter(email__iexact=email).first()
            if user is not None and user.email:
                self._send_reset_email(request, user)
        return Response(
            {
                "status": True,
                "message": "If an account exists for that email, a reset link "
                "has been sent.",
            }
        )

    def _send_reset_email(self, request: HttpRequest, user: AppUser) -> None:
        base = trusted_public_base_url(request)
        if not base:
            # The only other source for the link is the Host header, which the
            # caller chooses. Sending that would mail the victim a real token
            # pointing at the attacker's site.
            logger.error(
                "Password reset for user %s not sent: set FRONTEND_BASE_URL to "
                "the address users browse to, so the emailed link can be trusted.",
                user.pk,
            )
            return
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)
        link = f"{base}/password-reset/confirm/{uid}/{token}"

        subject = "Reset your LibrePhotos password"
        body = (
            f"Hello {user.get_username()},\n\n"
            "We received a request to reset the password for your LibrePhotos "
            "account. Open the link below to choose a new password:\n\n"
            f"{link}\n\n"
            "If you did not request this, you can safely ignore this email; your "
            "password will not change.\n"
        )
        try:
            from api.models.email_config import EmailConfig

            from_email = EmailConfig.load().effective_from_email
            send_mail(
                subject,
                body,
                from_email,
                [user.email],
            )
        except Exception:
            # Never surface delivery failures to the caller (that would leak
            # whether the address exists); log for the administrator instead.
            logger.exception("Failed to send password-reset email")


class PasswordResetConfirmView(APIView):
    """Complete a password reset using the token from the emailed link."""

    permission_classes = (AllowAny,)
    throttle_classes = (AuthRateThrottle,)

    @extend_schema(
        request=PasswordResetConfirmRequest,
        responses=PasswordResetDoneSerializer,
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        # A missing parameter is the code missing_parameters.
        data = parse_body(request, PasswordResetConfirmRequest)
        uid = data["uid"]
        token = data["token"]
        new_password = data["new_password"]

        # The web client tells these two 400s apart by their codes.
        user = self._user_from_uid(uid)
        if user is None or not (
            default_token_generator.check_token(user, token)
            or resets_in_window(request, user, token)
        ):
            raise ValidationError(
                "Invalid or expired reset link", code="invalid_reset_link"
            )

        try:
            validate_password(new_password, user)
        except DjangoValidationError as exc:
            raise ValidationError(
                {"new_password": " ".join(exc.messages)}, code="weak_password"
            ) from exc

        if set_new_password(user, new_password):
            save_user_fields(user, ["password"])
        return Response(
            {
                "status": True,
                "message": "Password has been reset",
                "username": user.get_username(),
            }
        )

    def _user_from_uid(self, uid: str) -> AppUser | None:
        try:
            pk = force_str(urlsafe_base64_decode(uid))
            return User.objects.get(pk=pk)
        except TypeError, ValueError, OverflowError, User.DoesNotExist:
            return None
