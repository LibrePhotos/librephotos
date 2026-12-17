from __future__ import annotations

import datetime
import uuid
from typing import TypedDict

from rest_framework import serializers

from api.serializers.photo_edits import RENDITION_STATES


class PhotoTrimUpdateRequest(serializers.Serializer[None]):
    start = serializers.FloatField(help_text="Seconds into the original")
    end = serializers.FloatField(help_text="Seconds into the original")
    exact = serializers.BooleanField(
        default=False,
        help_text="True encodes the cut again so it starts exactly at start; false "
        "copies the streams and moves the start back to the keyframe at or before it",
    )
    base_version = serializers.IntegerField(
        min_value=0,
        required=False,
        help_text="The edit version the client opened (0 for a video never trimmed); "
        "a save on another one is refused with 409 edit_moved_on",
    )


class PhotoTrimState(TypedDict):
    photo_id: uuid.UUID
    start: float | None
    end: float | None
    exact: bool
    duration: float | None
    version: int
    rendition: str
    updated_at: datetime.datetime | None


class PhotoTrimStateSerializer(serializers.Serializer[PhotoTrimState]):
    photo_id = serializers.UUIDField()
    start = serializers.FloatField(allow_null=True)
    end = serializers.FloatField(allow_null=True)
    exact = serializers.BooleanField()
    duration = serializers.FloatField(
        allow_null=True, help_text="The original's length in seconds"
    )
    version = serializers.IntegerField(min_value=0)
    rendition = serializers.ChoiceField(choices=RENDITION_STATES)
    updated_at = serializers.DateTimeField(allow_null=True)


class PhotoTrimSummarySerializer(serializers.Serializer[None]):
    start = serializers.FloatField()
    end = serializers.FloatField()
    exact = serializers.BooleanField()
