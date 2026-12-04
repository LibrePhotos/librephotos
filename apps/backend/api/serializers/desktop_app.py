from typing import TypedDict

from rest_framework import serializers

from api.drf.params import JsonBooleanField


class DesktopAppInfo(TypedDict):
    available: bool
    platform: str | None
    opens_with: str | None


class DesktopAppSerializer(serializers.Serializer[DesktopAppInfo]):
    available = serializers.BooleanField(
        help_text="LibrePhotos runs as the desktop program, and this request comes"
        " from a browser on the same computer."
    )
    platform = serializers.CharField(
        allow_null=True, help_text="windows or macos; null when not available."
    )
    opens_with = serializers.CharField(
        allow_null=True,
        help_text="Where the user finds LibrePhotos to open it again: desktop_icon,"
        " start_menu, dock, applications or same_way (none of them is known);"
        " null when not available.",
    )


class QuitDesktopAppRequest(serializers.Serializer[None]):
    force = JsonBooleanField(
        default=False, help_text="Quit although photos are being read right now."
    )
