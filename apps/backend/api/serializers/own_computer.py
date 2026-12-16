from __future__ import annotations

from typing import TypedDict

from rest_framework import serializers

from api.accounts.sessions import MIN_PASSWORD_LENGTH
from api.drf.params import JsonBooleanField

ENTRIES = ("password", "window", "password_first")
PAGES = ("photos", "password")
WINDOW_ANSWERS = ("opened", "not_opened", "cancelled", "unavailable", "busy")
DEVICE_STATES = ("this_computer", "home_network", "given", "server")


class OwnComputerInfo(TypedDict):
    here: bool
    entry: str
    asks: bool


class OwnComputerSerializer(serializers.Serializer[OwnComputerInfo]):
    here = serializers.BooleanField(
        help_text="LibrePhotos runs as the Windows, Mac or Linux program, and this request"
        " comes from a browser on the same computer."
    )
    entry = serializers.ChoiceField(
        choices=ENTRIES,
        help_text="How to get in: with a name and a password; with a window the"
        " program opens, because the only account has no password; or only after a"
        " password was chosen. Always password for another device.",
    )
    asks = serializers.BooleanField(
        help_text="Windows or the Mac asks who it is before the window shows the"
        " photos."
    )


class AskingRequest(serializers.Serializer[None]):
    ask = JsonBooleanField(
        help_text="Let Windows or the Mac ask who it is each time LibrePhotos opens."
    )


class OpenWindowRequest(serializers.Serializer[None]):
    page = serializers.ChoiceField(
        choices=PAGES,
        help_text="photos: a window that is signed in if the only account has no"
        " password. password: a window where the first admin chooses a new one.",
    )


class OpenedWindow(TypedDict):
    answer: str


class OpenedWindowSerializer(serializers.Serializer[OpenedWindow]):
    answer = serializers.ChoiceField(
        choices=WINDOW_ANSWERS,
        help_text="not_opened: the program found no browser to open. cancelled: the"
        " person did not confirm who they are. unavailable: the computer cannot"
        " check that, for example because the account has no password in Windows."
        " busy: it already asks.",
    )


class EnterRequest(serializers.Serializer[None]):
    key = serializers.CharField(
        max_length=200,
        help_text="From the address of the window the program opened.",
    )


class SessionTokens(TypedDict):
    refresh: str
    access: str


class SessionTokensSerializer(serializers.Serializer[SessionTokens]):
    refresh = serializers.CharField()
    access = serializers.CharField()


class DevicesInfo(TypedDict):
    state: str
    can_change: bool
    address: str | None
    needs_password: bool


class DevicesSerializer(serializers.Serializer[DevicesInfo]):
    state = serializers.ChoiceField(
        choices=DEVICE_STATES,
        help_text="Who can connect. this_computer and home_network can be changed"
        " here; given: the program was started with --host; server: not the Windows"
        " or Mac program.",
    )
    can_change = serializers.BooleanField(
        help_text="This request comes from the computer that runs LibrePhotos."
    )
    address = serializers.CharField(
        allow_null=True,
        help_text="What other devices open in a browser; null when it is not known"
        " or nobody else can connect.",
    )
    needs_password = serializers.BooleanField(
        help_text="Letting other devices in needs a new password for your account."
    )


class DevicesRequest(serializers.Serializer[None]):
    allow = JsonBooleanField(help_text="Let other devices in the home network connect.")
    password = serializers.CharField(
        required=False,
        default="",
        allow_blank=True,
        trim_whitespace=False,
        min_length=MIN_PASSWORD_LENGTH,
        help_text="Needed once, when your account has none. Ignored otherwise.",
    )
