from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Final

from django.core.files.uploadedfile import UploadedFile
from drf_spectacular.utils import PolymorphicProxySerializer, extend_schema_field
from rest_framework import serializers

from api.movies import document as doc
from api.movies.timeline import checked_timeline

MOVIE_ASPECTS: Final = tuple(doc.ASPECTS)
MOVIE_FITS: Final = doc.FITS
MOVIE_SPEEDS: Final = tuple((speed, speed) for speed in doc.SPEEDS)
MOVIE_TITLE_SIZES: Final = doc.TITLE_SIZES
MOVIE_TITLE_POSITIONS: Final = doc.TITLE_POSITIONS
MOVIE_EXPORT_STATES: Final = (
    "none",
    "queued",
    "running",
    "done",
    "failed",
    "cancelled",
)
MOVIE_VIDEO_KINDS: Final = ("video",)
MOVIE_PHOTO_KINDS: Final = ("photo",)
TITLE_FIELD_PREFIX: Final = "title-"


class MovieVideoClipSerializer(serializers.Serializer[None]):
    id = serializers.RegexField(doc.ID_PATTERN.pattern, max_length=36)
    photo_id = serializers.UUIDField()
    kind = serializers.ChoiceField(choices=MOVIE_VIDEO_KINDS)
    start = serializers.FloatField(min_value=0, max_value=doc.MAX_SOURCE_SECONDS)
    end = serializers.FloatField(min_value=0, max_value=doc.MAX_SOURCE_SECONDS)
    speed = serializers.ChoiceField(choices=MOVIE_SPEEDS)
    volume = serializers.FloatField(min_value=0, max_value=doc.MAX_VOLUME)
    fit = serializers.ChoiceField(choices=MOVIE_FITS)
    dissolve = serializers.FloatField(min_value=0, max_value=doc.MAX_DISSOLVE)


class MoviePhotoClipSerializer(serializers.Serializer[None]):
    id = serializers.RegexField(doc.ID_PATTERN.pattern, max_length=36)
    photo_id = serializers.UUIDField()
    kind = serializers.ChoiceField(choices=MOVIE_PHOTO_KINDS)
    duration = serializers.FloatField(
        min_value=doc.PHOTO_SECONDS[0], max_value=doc.PHOTO_SECONDS[1]
    )
    fit = serializers.ChoiceField(choices=MOVIE_FITS)
    dissolve = serializers.FloatField(min_value=0, max_value=doc.MAX_DISSOLVE)


class MovieTitleSerializer(serializers.Serializer[None]):
    id = serializers.RegexField(doc.ID_PATTERN.pattern, max_length=36)
    clip_id = serializers.RegexField(doc.ID_PATTERN.pattern, max_length=36)
    offset = serializers.FloatField(min_value=0, max_value=doc.MAX_MOVIE_SECONDS)
    duration = serializers.FloatField(
        min_value=doc.TITLE_SECONDS[0], max_value=doc.TITLE_SECONDS[1]
    )
    text = serializers.CharField(max_length=doc.MAX_TEXT)
    size = serializers.ChoiceField(choices=MOVIE_TITLE_SIZES)
    position = serializers.ChoiceField(choices=MOVIE_TITLE_POSITIONS)


class MovieMusicSettingsSerializer(serializers.Serializer[None]):
    volume = serializers.FloatField(min_value=0, max_value=doc.MAX_VOLUME)
    start = serializers.FloatField(min_value=0, max_value=doc.MAX_MOVIE_SECONDS)
    fade_out = serializers.BooleanField()


@extend_schema_field(
    PolymorphicProxySerializer(
        component_name="MovieClip",
        serializers=[MovieVideoClipSerializer, MoviePhotoClipSerializer],
        resource_type_field_name="kind",
        many=True,
    )
)
class MovieClipListField(serializers.ListField):
    pass


class MovieDocumentSerializer(serializers.Serializer[None]):
    version = serializers.IntegerField(min_value=doc.VERSION, max_value=doc.VERSION)
    aspect = serializers.ChoiceField(choices=MOVIE_ASPECTS)
    clips = MovieClipListField(child=serializers.DictField(), max_length=doc.MAX_CLIPS)
    titles = MovieTitleSerializer(many=True)
    music = MovieMusicSettingsSerializer(allow_null=True)


@extend_schema_field(MovieDocumentSerializer)
class MovieDocumentField(serializers.Field[object, object, object, object]):
    def to_internal_value(self, data: object) -> object:
        return data

    def to_representation(self, value: object) -> object:
        return value


def _invalid(field: str, message: str, code: str) -> serializers.ValidationError:
    return serializers.ValidationError({field: [message]}, code=code)


def parse_movie_document(data: doc.Json) -> doc.Document:
    try:
        document = doc.parse_document(data)
        checked_timeline(document)
    except doc.DocumentError as error:
        raise _invalid(error.field, error.message, error.code) from error
    return document


class MovieCreateRequest(serializers.Serializer[None]):
    title = serializers.CharField(max_length=200)
    photo_ids = serializers.ListField(
        child=serializers.UUIDField(), max_length=doc.MAX_CLIPS, required=False
    )
    aspect = serializers.ChoiceField(choices=MOVIE_ASPECTS, default="16:9")


class MovieDuplicateRequest(serializers.Serializer[None]):
    title = serializers.CharField(max_length=200, required=False)


class MovieUpdateRequest(serializers.Serializer[None]):
    title = serializers.CharField(max_length=200)
    document = MovieDocumentField()
    base_version = serializers.IntegerField(min_value=0)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        return {**attrs, "document": parse_movie_document(attrs["document"])}


class MovieMediaRequest(serializers.Serializer[None]):
    photo_ids = serializers.ListField(
        child=serializers.UUIDField(), max_length=doc.MAX_CLIPS
    )


class MovieMusicRequest(serializers.Serializer[None]):
    file = serializers.FileField()


class MovieExportRequest(serializers.Serializer[None]):
    base_version = serializers.IntegerField(min_value=0)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        raw = self.initial_data
        titles: dict[str, UploadedFile] = {}
        if isinstance(raw, Mapping):
            for key in raw:
                if not isinstance(key, str) or not key.startswith(TITLE_FIELD_PREFIX):
                    continue
                upload = raw[key]
                if not isinstance(upload, UploadedFile):
                    raise _invalid(key, "Must be a PNG file.", "invalid_title")
                titles[key.removeprefix(TITLE_FIELD_PREFIX)] = upload
        return {**attrs, "titles": titles}


class MovieExportSerializer(serializers.Serializer[Mapping[str, object]]):
    state = serializers.ChoiceField(choices=MOVIE_EXPORT_STATES)
    progress = serializers.IntegerField(min_value=0, max_value=100)
    photo_id = serializers.UUIDField(allow_null=True)
    image_hash = serializers.CharField(allow_null=True)
    error = serializers.CharField(allow_null=True)
    job_id = serializers.CharField(allow_null=True)
    version = serializers.IntegerField(allow_null=True)


class MovieCoverSerializer(serializers.Serializer[None]):
    image_hash = serializers.CharField()
    thumbnail_version = serializers.IntegerField()
    type = serializers.CharField()


class MovieSummarySerializer(serializers.Serializer[Mapping[str, object]]):
    id = serializers.UUIDField()
    title = serializers.CharField()
    aspect = serializers.ChoiceField(choices=MOVIE_ASPECTS)
    duration = serializers.FloatField()
    clip_count = serializers.IntegerField()
    covers = MovieCoverSerializer(many=True)
    version = serializers.IntegerField()
    updated_at = serializers.DateTimeField()
    export = MovieExportSerializer()


class MovieMediaSerializer(serializers.Serializer[None]):
    image_hash = serializers.CharField()
    type = serializers.CharField()
    duration = serializers.FloatField(allow_null=True)
    width = serializers.IntegerField(allow_null=True)
    height = serializers.IntegerField(allow_null=True)
    has_audio = serializers.BooleanField()
    playback_type = serializers.CharField(allow_null=True)
    thumbnail_version = serializers.IntegerField()
    trim_start = serializers.FloatField(allow_null=True)
    trim_end = serializers.FloatField(allow_null=True)
    available = serializers.BooleanField()
    name = serializers.CharField(allow_blank=True)
    taken_at = serializers.DateTimeField(allow_null=True)


class MovieMusicFileSerializer(serializers.Serializer[None]):
    name = serializers.CharField()
    duration = serializers.FloatField()


class MovieSerializer(MovieSummarySerializer):
    document = MovieDocumentField()
    media = serializers.DictField(child=MovieMediaSerializer())
    music_file = MovieMusicFileSerializer(allow_null=True)


class MovieMediaResponse(serializers.Serializer[Mapping[str, object]]):
    media = serializers.DictField(child=MovieMediaSerializer())
