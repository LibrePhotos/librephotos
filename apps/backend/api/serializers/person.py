import datetime
from collections.abc import Callable
from typing import Any, TypeVar

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import OuterRef, Prefetch, QuerySet
from django.utils import timezone
from rest_framework import serializers

from api.drf.request_user import request_user
from api.faces.merge_suggestions import (
    DEFAULT_MERGE_SUGGESTIONS,
    KINDS_OF_FILTER,
    MAX_MERGE_SUGGESTIONS,
    MIN_MERGE_SIMILARITY,
    SAMPLE_FACES_PER_PERSON,
    MergeSuggestion,
    SuggestedPerson,
)
from api.faces.name_matching import recipients_of, request_name_matching
from api.models import Face, Person, PersonGroup, Photo, User
from api.models.person import clean_person_name, matching_person_ids
from api.serializers.fields import loaded_list

_T = TypeVar("_T")


# Sentinel telling ``PersonSerializer`` that the queryset did not carry the
# first-face annotations, so it has to look the face up itself.
_UNANNOTATED = object()


def first_face_of_person(user: User) -> QuerySet[Face]:
    """The face a person without a chosen cover falls back to, for a Subquery.

    Correlated on ``OuterRef("pk")`` of a Person queryset. The People list and
    the mobile person feed both annotate from it, so the cover a phone mirrors
    is the one the web shows. Scoped to the requester's own photos, following
    the owned_by / visible_to convention (#2031): ``cluster_owner`` scopes the
    person, not its faces, so without this a face attached from another user's
    photo would put that photo's image hash in this user's people (#2047).
    """
    return (
        Face.objects.owned_by(user)
        .filter(person=OuterRef("pk"), deleted=False)
        .order_by("id")
    )


def person_groups_prefetch(through: str = "") -> Prefetch:
    """The group ids ``PersonSerializer.group_ids`` reads (#1126), one query
    for a whole list. ``through`` is the path from the queried model to the
    person, e.g. ``photos__faces__person__`` on an event album."""
    return Prefetch(
        f"{through}groups",
        queryset=PersonGroup.objects.only("id").order_by("pk"),
        to_attr="loaded_groups",
    )


def name_taken(user: User, person: Person, name: str) -> bool:
    others = (
        Person.objects.owned_by(user).filter(kind=person.kind).exclude(pk=person.pk)
    )
    return bool(matching_person_ids(others, name))


def _name_taken_error(name: str) -> serializers.ValidationError:
    return serializers.ValidationError(
        f"Person '{name}' already exists.", code="unique"
    )


class FreePersonName:
    requires_context = True

    def __call__(self, value: str, field: serializers.Field) -> None:
        person = getattr(field.parent, "instance", None)
        if not value or not isinstance(person, Person):
            return
        if name_taken(request_user(field.context["request"]), person, value):
            raise _name_taken_error(value)


PERSON_VISIBILITY: dict[str, bool | None] = {
    "shown": False,
    "hidden": True,
    "all": None,
}


class PersonListQuery(serializers.Serializer[None]):
    """People: all of them, or the ones in one group (#1126)."""

    group = serializers.IntegerField(
        required=False,
        min_value=1,
        help_text="Only the people in this group of yours",
    )
    visibility = serializers.ChoiceField(
        choices=list(PERSON_VISIBILITY),
        default="shown",
        help_text="shown (the default): the people you did not hide; hidden: "
        "only the ones you hid; all: both",
    )
    min_photos = serializers.IntegerField(
        required=False,
        min_value=1,
        help_text="Only the people on at least this many of your photos",
    )


class PersonSerializer(serializers.ModelSerializer):
    face_url = serializers.SerializerMethodField()
    face_photo_url = serializers.SerializerMethodField()
    video = serializers.SerializerMethodField()
    group_ids = serializers.SerializerMethodField(
        help_text="The ids of the owner's groups the person is in"
    )
    newPersonName = serializers.CharField(
        max_length=100, default="", write_only=True, validators=[FreePersonName()]
    )
    cover_photo = serializers.CharField(max_length=100, default="", write_only=True)
    birth_date = serializers.DateField(
        required=False,
        allow_null=True,
        help_text=(
            "The person's birth date, or null. Only the owner sees it: it is in "
            "no photo's people and no shared or public payload"
        ),
    )
    hidden = serializers.BooleanField(
        required=False,
        help_text="Whether the owner hid the person from the People list, "
        "search suggestions and the yearly Rewind",
    )

    class Meta:
        model = Person
        fields = (
            "name",
            "face_url",
            "face_count",
            "face_photo_url",
            "video",
            "id",
            "newPersonName",
            "cover_photo",
            "group_ids",
            "birth_date",
            "hidden",
        )

    def _first_face_value(
        self,
        obj: Person,
        annotation: str,
        resolve: Callable[[Face], _T],
    ) -> _T | None:
        """Value taken from the person's first face, without a query per person.

        ``PersonViewSet`` annotates the values this serializer needs off the
        first face, because otherwise every person costs an ``exists()``, a
        ``first()`` and a photo fetch: eight extra round trips each, which is
        what made the people page take seconds to show its first cover
        (issue #618). Serializers instantiated on a plain (unannotated) person
        still work, they just pay for the lookup.
        """
        value: Any = getattr(obj, annotation, _UNANNOTATED)
        if value is not _UNANNOTATED:
            return value
        face = obj.faces.first()
        return resolve(face) if face else None

    def get_face_url(self, obj: Person) -> str:
        if obj.cover_face:
            name = obj.cover_face.image.name
            # A face with a cover always has its image stored.
            assert name is not None
            return "/media/" + name
        image = self._first_face_value(
            obj, "first_face_image", lambda face: face.image.name
        )
        return "/media/" + image if image else ""

    def get_face_photo_url(self, obj: Person) -> str:
        if obj.cover_photo:
            return obj.cover_photo.image_hash
        image_hash = self._first_face_value(
            obj,
            "first_face_photo_hash",
            lambda face: face.photo.image_hash if face.photo else None,
        )
        return image_hash or ""

    def get_video(self, obj: Person) -> bool:
        if obj.cover_photo:
            return bool(obj.cover_photo.video)
        video = self._first_face_value(
            obj,
            "first_face_photo_video",
            lambda face: face.photo.video if face.photo else None,
        )
        # A boolean, never the string "False": the frontend parses the list
        # strictly, so one person without faces would empty it (#2151).
        return bool(video)

    def get_group_ids(self, obj: Person) -> list[int]:
        """The person's group ids, from ``person_groups_prefetch`` when the
        queryset has it (the People list, an event's people). Like the cover
        fields, a person serialized on its own still works: it pays one query.
        Only the owner can put a person in a group, and only in their own.
        """
        if hasattr(obj, "loaded_groups"):
            groups = loaded_list(obj, "loaded_groups", PersonGroup)
            return [group.pk for group in groups]
        return list(obj.groups.order_by("pk").values_list("pk", flat=True))

    def _requester(self) -> User:
        # PersonViewSet runs behind IsAuthenticated, so the request has a user.
        return request_user(self.context["request"])

    def validate_birth_date(self, value: datetime.date | None) -> datetime.date | None:
        # A day of slack: the owner's today can be the server's tomorrow.
        latest = timezone.now().date() + datetime.timedelta(days=1)
        if value is not None and value > latest:
            raise serializers.ValidationError(
                "The birth date cannot be in the future", code="future_date"
            )
        return value

    def update(self, instance: Person, validated_data: dict[str, Any]) -> Person:
        """Rename, or set the cover; and set or clear the birth date (#2750).

        A rename and a cover in one request rename only, as before the birth
        date came. A request with none of them changes nothing.
        """
        fields: list[str] = []
        changes_hidden = (
            validated_data.get("hidden", instance.hidden) != instance.hidden
        )
        if "hidden" in validated_data:
            instance.hidden = validated_data["hidden"]
            fields.append("hidden")
        if "birth_date" in validated_data:
            instance.birth_date = validated_data["birth_date"]
            fields.append("birth_date")
        if "newPersonName" in validated_data:
            instance.name = clean_person_name(validated_data["newPersonName"])
            fields.append("name")
        elif "cover_photo" in validated_data:
            fields += ["cover_photo", "cover_face"]
        if not fields:
            return instance
        try:
            with transaction.atomic():
                if changes_hidden:
                    request_name_matching(recipients_of(self._requester()))
                if "cover_photo" in fields:
                    self._set_cover(instance, validated_data["cover_photo"])
                instance.save(update_fields=fields)
        except IntegrityError:
            raise _name_taken_error(instance.name) from None
        return instance

    def _set_cover(self, instance: Person, photo_ref: str) -> None:
        # Backward compatibility:
        # older frontend paths send image_hash, newer paths send Photo UUID.
        own_photos = Photo.objects.owned_by(self._requester()).select_for_update(
            no_key=True
        )
        photo = own_photos.filter(image_hash=photo_ref).first()

        if photo is None:
            try:
                photo = own_photos.filter(pk=photo_ref).first()
            except ValueError, TypeError, DjangoValidationError:
                photo = None

        if photo is None:
            raise serializers.ValidationError(
                {"cover_photo": f"Photo not found: {photo_ref}"}
            )

        instance.cover_photo = photo
        instance.cover_face = photo.faces.filter(person=instance).first()

    def delete(self, validated_data: dict[str, Any], id: int) -> None:
        person = Person.objects.filter(id=id).get()
        person.delete()


# A person page selection is explicit (its "Select all" is not offered for
# this action), so a cap far above a manual selection only bounds the IN list.
MAX_REMOVE_PHOTOS = 10000


class PersonRemovePhotosRequest(serializers.Serializer[None]):
    photo_ids = serializers.ListField(
        child=serializers.UUIDField(),
        allow_empty=False,
        max_length=MAX_REMOVE_PHOTOS,
        help_text="Ids of the photos to take this person off",
    )


class PersonRemovePhotosResponseSerializer(serializers.Serializer[None]):
    removed = serializers.IntegerField(
        help_text="How many of the person's faces went back to unknown"
    )
    photo_count = serializers.IntegerField(
        help_text="How many photos no longer show this person"
    )
    write_error = serializers.CharField(
        allow_null=True,
        help_text="Why some face tags were not written to their files, or null",
    )


MAX_HIDE_PEOPLE = 10000


class PersonHiddenRequest(serializers.Serializer[None]):
    person_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
        max_length=MAX_HIDE_PEOPLE,
        help_text="Ids of your people to hide or show again",
    )
    hidden = serializers.BooleanField(
        help_text="true hides them, false shows them again"
    )


class PersonHiddenResponseSerializer(serializers.Serializer[None]):
    people = serializers.IntegerField(
        help_text="How many of the ids are your people, now all hidden or shown"
    )


class PersonMergeRequest(serializers.Serializer[None]):
    person = serializers.IntegerField(
        error_messages={
            "required": "No person provided",
            "null": "No person provided",
        },
        help_text="The person to merge into this one; it is deleted",
    )


class PersonMergeResponseSerializer(serializers.Serializer[None]):
    moved = serializers.IntegerField(
        help_text="How many faces moved from the merged person to this one"
    )
    photo_count = serializers.IntegerField(
        help_text="How many photos now show this person instead"
    )
    write_queued = serializers.BooleanField(
        help_text=(
            "Whether the face tags of those photos are being written to their "
            "files in the background (the owner's face tag setting)"
        )
    )


class MergeSuggestionsQuery(serializers.Serializer[None]):
    people = serializers.ChoiceField(
        choices=list(KINDS_OF_FILTER),
        default="all",
        help_text=(
            "Which people to pair: named (people you named), unnamed (face "
            "clusters) or all"
        ),
    )
    limit = serializers.IntegerField(
        default=DEFAULT_MERGE_SUGGESTIONS,
        min_value=1,
        max_value=MAX_MERGE_SUGGESTIONS,
        help_text="The most pairs to return",
    )


class MergeSuggestionPersonSerializer(serializers.Serializer[SuggestedPerson]):
    id = serializers.IntegerField()
    name = serializers.CharField()
    kind = serializers.ChoiceField(choices=Person.KIND_CHOICES)
    face_count = serializers.IntegerField(
        help_text=(
            "A named person's labelled faces; for an unnamed one, the faces "
            "its cluster suggests"
        )
    )
    face_url = serializers.CharField(
        help_text="The person's cover face crop, as on the People list"
    )
    sample_face_urls = serializers.ListField(
        child=serializers.CharField(),
        help_text=f"Up to {SAMPLE_FACES_PER_PERSON} face crops of the person",
    )


class MergeSuggestionSerializer(serializers.Serializer[MergeSuggestion]):
    person = MergeSuggestionPersonSerializer(
        help_text=(
            "The person to keep: a named one over an unnamed one, then the one "
            "with more faces, then the older one"
        )
    )
    other = MergeSuggestionPersonSerializer(
        help_text="The person to merge into the one kept"
    )
    similarity = serializers.FloatField(
        help_text=(
            "Cosine similarity of the two people's mean face encodings, "
            f"{MIN_MERGE_SIMILARITY} to 1"
        )
    )


class MergeSuggestionsResponseSerializer(serializers.Serializer[None]):
    results = MergeSuggestionSerializer(many=True)


class DifferentPeopleRequest(serializers.Serializer[None]):
    person = serializers.IntegerField(help_text="One of the two people")
    other = serializers.IntegerField(help_text="The other one")
