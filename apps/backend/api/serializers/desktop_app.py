from typing import TypedDict

from rest_framework import serializers

from api.drf.params import JsonBooleanField


class DesktopAppInfo(TypedDict):
    available: bool
    platform: str | None
    opens_with: str | None
    starts_with_computer: bool | None
    ask_to_start_with_computer: bool


class DesktopAppSerializer(serializers.Serializer[DesktopAppInfo]):
    available = serializers.BooleanField(
        help_text="LibrePhotos runs as the desktop program, and this request comes"
        " from a browser on the same computer."
    )
    platform = serializers.CharField(
        allow_null=True,
        help_text="windows, macos or linux, which names the file manager; null when not"
        " available.",
    )
    opens_with = serializers.CharField(
        allow_null=True,
        help_text="Where the user finds LibrePhotos to open it again: desktop_icon,"
        " start_menu, dock, applications, app_menu or same_way (none of them is known);"
        " null when not available.",
    )
    starts_with_computer = serializers.BooleanField(
        allow_null=True,
        help_text="LibrePhotos opens by itself when the computer starts; null when"
        " this program cannot change it.",
    )
    ask_to_start_with_computer = serializers.BooleanField(
        help_text="Ask this admin once whether LibrePhotos should open by itself when"
        " the computer starts: nobody answered yet, it is off, they have photos, and"
        " this is not the start they created their account in."
    )


class StartWithComputerRequest(serializers.Serializer[None]):
    on = JsonBooleanField(
        default=None,
        allow_null=True,
        help_text="Whether LibrePhotos opens by itself when the computer starts;"
        " null leaves it as it is. Every answer ends ask_to_start_with_computer.",
    )


class ShownInFolderSerializer(serializers.Serializer[dict[str, bool]]):
    shown = serializers.BooleanField(
        help_text="The file manager shows the photo's file. false: the drive has"
        " not answered yet; the folder opens if it answers within half a minute."
    )


class QuitDesktopAppRequest(serializers.Serializer[None]):
    force = JsonBooleanField(
        default=False, help_text="Quit although photos are being read right now."
    )
