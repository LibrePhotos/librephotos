from typing import Any

from django.db.models import QuerySet
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from api.albums.covers import attach_cover_photos, attach_nested_covers
from api.drf.params import JsonStringField
from api.models import SmartTag, SmartTagPhoto, Tag
from api.models.smart_tag import MAX_THRESHOLD, MIN_THRESHOLD
from api.models.tag_tree import attach_tree_counts, nested_tags
from api.serializers.fields import declare_fields
from api.serializers.photos import (
    GroupedPhotosSerializer,
    PhotoHashListSerializer,
)
from api.serializers.PhotosGroupedByDate import (
    filter_photos_by_media_type,
    get_photos_ordered_by_date,
)
from api.smart_tags import examples
from api.smart_tags.classifier import MIN_CLASSIFIER_EXAMPLES
from api.smart_tags.suggestions import MAX_SUGGESTIONS

UNKNOWN_TAG = "Unknown tag."
TAG_INSIDE_ITSELF = "A tag cannot go inside itself or a tag inside it."


@extend_schema_field(OpenApiTypes.INT)
class OwnedTagField(serializers.PrimaryKeyRelatedField):
    default_error_messages = {
        **serializers.PrimaryKeyRelatedField.default_error_messages,
        "does_not_exist": UNKNOWN_TAG,
    }

    def get_queryset(self) -> QuerySet[Tag]:
        return Tag.objects.owned_by(getattr(self.context.get("request"), "user", None))


class TagSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tag
        fields = ("id", "name", "photo_count", "parent")
        read_only_fields = ("id", "photo_count")

    def validate_name(self, value: str) -> str:
        name = value.strip()
        if not name:
            raise serializers.ValidationError("Tag name may not be empty.")

        request = self.context.get("request")
        owner = request.user if request else None
        taken = Tag.objects.owned_by(owner).filter(name=name)
        if self.instance:
            taken = taken.exclude(pk=self.instance.pk)
        if taken.exists():
            raise serializers.ValidationError(f"Tag '{name}' already exists.")
        return name


declare_fields(TagSerializer, parent=OwnedTagField(allow_null=True, required=False))


class TagListSerializer(serializers.ModelSerializer):
    cover_photos = PhotoHashListSerializer(many=True, read_only=True)
    child_count = serializers.IntegerField(read_only=True)
    total_photo_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Tag
        fields = (
            "id",
            "name",
            "photo_count",
            "cover_photos",
            "parent",
            "child_count",
            "total_photo_count",
        )
        read_only_fields = ("parent",)


class TagAncestorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tag
        fields = ("id", "name")


class GroupedTagPhotosSerializer(serializers.ModelSerializer):
    total_photo_count = serializers.IntegerField(read_only=True)
    ancestors = serializers.SerializerMethodField()
    children = serializers.SerializerMethodField()
    grouped_photos = serializers.SerializerMethodField()

    class Meta:
        model = Tag
        fields = (
            "id",
            "name",
            "parent",
            "photo_count",
            "total_photo_count",
            "ancestors",
            "children",
            "grouped_photos",
        )
        read_only_fields = ("parent", "photo_count")

    @extend_schema_field(TagAncestorSerializer(many=True))
    def get_ancestors(self, obj: Tag) -> list[dict[str, Any]]:
        pks = self.context["tree"].ancestors(obj.pk)
        owner = getattr(self.context.get("request"), "user", None)
        found = Tag.objects.owned_by(owner).in_bulk(pks)
        return serializers.ListSerializer(
            child=TagAncestorSerializer(),
            instance=[found[pk] for pk in pks if pk in found],
        ).data

    @extend_schema_field(TagListSerializer(many=True))
    def get_children(self, obj: Tag) -> list[dict[str, Any]]:
        tree = self.context["tree"]
        children = list(obj.children.order_by("name"))
        attach_cover_photos(children, "cover_photos")
        attach_nested_covers(children, "cover_photos", nested_tags(children, tree))
        attach_tree_counts(children, tree)
        return serializers.ListSerializer(
            child=TagListSerializer(), instance=children, context=self.context
        ).data

    @extend_schema_field(GroupedPhotosSerializer(many=True))
    def get_grouped_photos(self, obj: Tag) -> list[dict[str, Any]]:
        photos = filter_photos_by_media_type(
            self.context["photos"], self.context.get("request")
        )
        grouped_photos = get_photos_ordered_by_date(photos)
        # ``.data`` of a many=True serializer is a ReturnList; build it through
        # ListSerializer so the static type matches the runtime value.
        return serializers.ListSerializer(
            child=GroupedPhotosSerializer(),
            instance=grouped_photos,
            context=self.context,
        ).data


class TagListQuery(serializers.Serializer[None]):
    photo = serializers.CharField(
        required=False,
        allow_blank=True,
        help_text="Only the tags of this photo (id or image hash)",
    )


class TagCreateRequest(serializers.Serializer[None]):
    """What create reads before ``TagSerializer`` validates the body itself:
    the name, to answer with the existing tag of that name."""

    name = serializers.CharField(required=False, allow_blank=True, default="")


class TagPhotosRequest(serializers.Serializer[None]):
    """Photos to attach or detach: ``photos`` (ids or image hashes), or
    ``select_all`` with the ``query`` on screen minus ``excluded_hashes``."""

    select_all = serializers.BooleanField(default=False)
    photos = serializers.ListField(child=serializers.CharField(), required=False)
    query = serializers.DictField(default=dict)
    excluded_hashes = serializers.ListField(
        child=JsonStringField(), default=list, allow_null=True
    )


class TagRemoveRequest(TagPhotosRequest):
    include_descendants = serializers.BooleanField(default=False)


class RemovedPhotosSerializer(serializers.Serializer[None]):
    tag = serializers.IntegerField()
    photos = serializers.ListField(child=serializers.UUIDField())


class TagRemoveResponse(serializers.ModelSerializer):
    removed = RemovedPhotosSerializer(many=True, read_only=True)
    removed_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Tag
        fields = ("id", "name", "photo_count", "parent", "removed", "removed_count")
        read_only_fields = fields


class TagMergeRequest(serializers.Serializer[None]):
    tag = serializers.IntegerField(
        error_messages={"required": "No tag provided", "null": "No tag provided"},
        help_text="The tag to merge into this one; it is deleted",
    )


class SmartTagSerializer(serializers.ModelSerializer):
    examples = serializers.SerializerMethodField()
    rejections = serializers.SerializerMethodField()
    automatic = serializers.SerializerMethodField()
    min_examples = serializers.SerializerMethodField()

    class Meta:
        model = SmartTag
        fields = (
            "auto_apply",
            "threshold",
            "calibrated",
            "examples",
            "rejections",
            "automatic",
            "min_examples",
        )
        read_only_fields = ("calibrated",)

    def validate_threshold(self, value: float) -> float:
        if not MIN_THRESHOLD <= value <= MAX_THRESHOLD:
            raise serializers.ValidationError(
                f"The threshold must be between {MIN_THRESHOLD} and {MAX_THRESHOLD}."
            )
        return value

    def get_examples(self, obj: SmartTag) -> int:
        return examples.positive_photos(obj.tag, obj).count()

    def get_rejections(self, obj: SmartTag) -> int:
        return examples.rejected_photos(obj.tag, obj).count()

    def get_automatic(self, obj: SmartTag) -> int:
        return obj.verdicts.filter(verdict=SmartTagPhoto.AUTO).count()

    def get_min_examples(self, obj: SmartTag) -> int:
        return MIN_CLASSIFIER_EXAMPLES


class SmartTagSuggestionSerializer(serializers.Serializer[None]):
    image_hash = serializers.CharField()
    video = serializers.BooleanField()
    score = serializers.FloatField()


class SmartTagSuggestionsSerializer(serializers.Serializer[None]):
    calibrated = serializers.BooleanField()
    results = SmartTagSuggestionSerializer(many=True)


class SmartTagSuggestionsQuery(serializers.Serializer[None]):
    count = serializers.IntegerField(
        required=False, default=30, min_value=1, max_value=MAX_SUGGESTIONS
    )


class SmartTagReviewRequest(serializers.Serializer[None]):
    confirmed = serializers.ListField(
        child=serializers.CharField(), default=list, max_length=MAX_SUGGESTIONS
    )
    rejected = serializers.ListField(
        child=serializers.CharField(), default=list, max_length=MAX_SUGGESTIONS
    )
