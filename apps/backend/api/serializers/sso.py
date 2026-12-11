"""The answer of the SSO login-screen config (``api/views/sso.py``).

Only for the OpenAPI schema: the view builds the dict.
"""

from rest_framework import serializers

from api.accounts.mobile_sso import allowed_redirect
from api.serializers.fields import declare_fields


class SSOProviderSerializer(serializers.Serializer[None]):
    id = serializers.CharField(help_text="The OIDC provider id")
    name = serializers.CharField(help_text="What the login button says it is")
    login_url = serializers.CharField(help_text="Where the login button points")


class SSOConfigSerializer(serializers.Serializer[None]):
    """``GET /api/auth/sso/config/``: whether to show the SSO login button."""

    enabled = serializers.BooleanField(
        help_text="SSO is on and at least one provider has a login URL"
    )
    providers = SSOProviderSerializer(many=True, help_text="Empty while SSO is off")


declare_fields(
    SSOConfigSerializer,
    label=serializers.CharField(allow_blank=True, help_text="The button's label"),
)


class MobileSSOStartQuery(serializers.Serializer[None]):
    redirect_uri = serializers.CharField(
        max_length=500,
        help_text="Where the browser hands the app its one-time code."
        " Must match MOBILE_SSO_REDIRECTS, or be the desktop app's loopback"
        " address http://127.0.0.1:<port>/sso while DESKTOP_SSO_LOOPBACK is on.",
    )
    code_challenge = serializers.RegexField(
        r"^[A-Za-z0-9_-]{43}$",
        help_text="base64url SHA-256 of the app's code_verifier, without padding.",
    )

    def validate_redirect_uri(self, value: str) -> str:
        if not allowed_redirect(value):
            raise serializers.ValidationError(
                "This app address is not allowed for single sign-on on this server."
                " The administrator can add it to MOBILE_SSO_REDIRECTS.",
                code="redirect_not_allowed",
            )
        return value


class MobileSSOTokenRequest(serializers.Serializer[None]):
    code = serializers.CharField(
        max_length=4000, help_text="The one-time code from the redirect."
    )
    code_verifier = serializers.RegexField(
        r"^[A-Za-z0-9._~-]{43,128}$",
        help_text="The secret whose SHA-256 the sign-in started with.",
    )
    renewable = serializers.BooleanField(
        required=False,
        default=False,
        help_text="For an app that keeps the refresh token: the sign-in may be"
        " renewed with rotate on /api/auth/token/refresh/.",
    )
