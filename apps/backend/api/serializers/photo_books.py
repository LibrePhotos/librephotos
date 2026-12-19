from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Final

from drf_spectacular.utils import PolymorphicProxySerializer, extend_schema_field
from rest_framework import serializers

from api.photo_books import document as doc

PHOTO_BOOK_SIZES: Final = doc.SIZES
PHOTO_BOOK_FITS: Final = doc.FITS
PHOTO_BOOK_FONTS: Final = doc.FONTS
PHOTO_BOOK_ALIGNS: Final = doc.ALIGNS
PHOTO_BOOK_PHOTO_KINDS: Final = ("photo",)
PHOTO_BOOK_TEXT_KINDS: Final = ("text",)
MAX_PHOTO_IDS: Final = 500
COLOUR_PATTERN: Final = f"^{doc.COLOUR_PATTERN.pattern}$"
ID_PATTERN: Final = f"^{doc.ID_PATTERN.pattern}$"


def _number(bounds: tuple[float, float]) -> serializers.FloatField:
    return serializers.FloatField(min_value=bounds[0], max_value=bounds[1])


class PhotoBookPhotoItemSerializer(serializers.Serializer[None]):
    id = serializers.RegexField(ID_PATTERN, max_length=36)
    kind = serializers.ChoiceField(choices=PHOTO_BOOK_PHOTO_KINDS)
    x = _number(doc.POSITION)
    y = _number(doc.POSITION)
    w = _number(doc.LENGTH)
    h = _number(doc.LENGTH)
    photo_id = serializers.UUIDField(allow_null=True)
    fit = serializers.ChoiceField(choices=PHOTO_BOOK_FITS)
    focus_x = _number(doc.FOCUS)
    focus_y = _number(doc.FOCUS)
    zoom = _number(doc.ZOOM)
    radius = _number(doc.RADIUS)


class PhotoBookTextItemSerializer(serializers.Serializer[None]):
    id = serializers.RegexField(ID_PATTERN, max_length=36)
    kind = serializers.ChoiceField(choices=PHOTO_BOOK_TEXT_KINDS)
    x = _number(doc.POSITION)
    y = _number(doc.POSITION)
    w = _number(doc.LENGTH)
    h = _number(doc.LENGTH)
    text = serializers.CharField(
        max_length=doc.MAX_TEXT, allow_blank=True, trim_whitespace=False
    )
    font = serializers.ChoiceField(choices=PHOTO_BOOK_FONTS)
    size = _number(doc.TEXT_SIZE)
    colour = serializers.RegexField(COLOUR_PATTERN, max_length=7)
    align = serializers.ChoiceField(choices=PHOTO_BOOK_ALIGNS)
    bold = serializers.BooleanField()
    italic = serializers.BooleanField()


@extend_schema_field(
    PolymorphicProxySerializer(
        component_name="PhotoBookItem",
        serializers=[PhotoBookPhotoItemSerializer, PhotoBookTextItemSerializer],
        resource_type_field_name="kind",
        many=True,
    )
)
class PhotoBookItemListField(serializers.ListField):
    pass


class PhotoBookPageSerializer(serializers.Serializer[None]):
    id = serializers.RegexField(ID_PATTERN, max_length=36)
    background = serializers.RegexField(COLOUR_PATTERN, max_length=7)
    items = PhotoBookItemListField(
        child=serializers.DictField(), max_length=doc.MAX_ITEMS
    )


class PhotoBookDocumentSerializer(serializers.Serializer[None]):
    version = serializers.IntegerField(min_value=doc.VERSION, max_value=doc.VERSION)
    size = serializers.ChoiceField(choices=PHOTO_BOOK_SIZES)
    margin = _number(doc.MARGIN)
    gap = _number(doc.GAP)
    pages = serializers.ListField(
        child=PhotoBookPageSerializer(), min_length=1, max_length=doc.MAX_PAGES
    )


@extend_schema_field(PhotoBookDocumentSerializer)
class PhotoBookDocumentField(serializers.Field[object, object, object, object]):
    def to_internal_value(self, data: object) -> object:
        return data

    def to_representation(self, value: object) -> object:
        return value


@extend_schema_field(PhotoBookPageSerializer)
class PhotoBookPageField(PhotoBookDocumentField):
    pass


def parse_photo_book_document(data: doc.Json) -> doc.Document:
    try:
        return doc.parse_document(data)
    except doc.DocumentError as error:
        raise serializers.ValidationError(
            {error.field: [error.message]}, code=error.code
        ) from error


class PhotoBookCreateRequest(serializers.Serializer[None]):
    title = serializers.CharField(max_length=200)
    document = PhotoBookDocumentField()

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        return {**attrs, "document": parse_photo_book_document(attrs["document"])}


class PhotoBookUpdateRequest(PhotoBookCreateRequest):
    base_version = serializers.IntegerField(min_value=0)


class PhotoBookDuplicateRequest(serializers.Serializer[None]):
    title = serializers.CharField(max_length=200, required=False)


class PhotoBookPhotosRequest(serializers.Serializer[None]):
    photo_ids = serializers.ListField(
        child=serializers.UUIDField(), max_length=MAX_PHOTO_IDS
    )


class PhotoBookFocusSerializer(serializers.Serializer[None]):
    x = serializers.FloatField(min_value=0, max_value=1)
    y = serializers.FloatField(min_value=0, max_value=1)


class PhotoBookPhotoSerializer(serializers.Serializer[None]):
    image_hash = serializers.CharField()
    thumbnail_version = serializers.IntegerField()
    width = serializers.IntegerField(allow_null=True)
    height = serializers.IntegerField(allow_null=True)
    taken_at = serializers.DateTimeField(allow_null=True)
    place = serializers.CharField(allow_null=True)
    caption = serializers.CharField(allow_null=True)
    available = serializers.BooleanField()
    focus = PhotoBookFocusSerializer(allow_null=True)


class PhotoBookSummarySerializer(serializers.Serializer[Mapping[str, object]]):
    id = serializers.UUIDField()
    title = serializers.CharField()
    size = serializers.ChoiceField(choices=PHOTO_BOOK_SIZES)
    page_count = serializers.IntegerField()
    photo_count = serializers.IntegerField()
    cover = PhotoBookPageField()
    photos = serializers.DictField(child=PhotoBookPhotoSerializer())
    version = serializers.IntegerField()
    updated_at = serializers.DateTimeField()


class PhotoBookSerializer(PhotoBookSummarySerializer):
    document = PhotoBookDocumentField()


class PhotoBookPhotosResponse(serializers.Serializer[Mapping[str, object]]):
    photos = serializers.DictField(child=PhotoBookPhotoSerializer())
