from typing import Any

from rest_framework import serializers

from api.faces.name_answers import AcceptedName
from api.models import Person
from api.serializers.face import FaceLabels
from api.serializers.fields import MAX_ID, declare_fields
from api.serializers.simple import SimpleUserSerializer

ANALYSIS_METHODS = ("clustering", "classification")
DEFAULT_MIN_CONFIDENCE = 0.7
NAME_LENGTH = 128


class SuggestionViewQuery(serializers.Serializer[None]):
    analysis_method = serializers.ChoiceField(
        choices=ANALYSIS_METHODS,
        default=ANALYSIS_METHODS[0],
        help_text="Whose own suggestions go before a shared name",
    )
    min_confidence = serializers.FloatField(
        default=DEFAULT_MIN_CONFIDENCE,
        help_text="The confidence from which an own suggestion goes first",
    )


class NamedPersonSerializer(serializers.ModelSerializer):
    class Meta:
        model = Person
        fields = ("id", "name")


class NameSuggestionSerializer(serializers.Serializer[None]):
    id = serializers.IntegerField(help_text="Which shared name; answers go to it")
    name = serializers.CharField()
    face_count = serializers.IntegerField(
        help_text="How many of the requester's faces have this name suggested"
    )
    existing_person = NamedPersonSerializer(
        allow_null=True,
        help_text="The requester's own person with this name, in any letter case",
    )


declare_fields(
    NameSuggestionSerializer,
    **{"from": SimpleUserSerializer(help_text="Who shares the name")},
)


class NameSuggestionListResponse(serializers.Serializer[dict[str, object]]):
    results = NameSuggestionSerializer(many=True)


def _id_field(**options: Any) -> serializers.IntegerField:
    return serializers.IntegerField(min_value=1, max_value=MAX_ID, **options)


def _face_ids(help_text: str, required: bool) -> serializers.ListField:
    return serializers.ListField(
        child=_id_field(),
        allow_empty=False,
        required=required,
        help_text=help_text,
    )


class AcceptNameRequest(SuggestionViewQuery):
    face_ids = _face_ids("Only these faces; every suggested one without it", False)
    name = serializers.CharField(
        required=False,
        max_length=NAME_LENGTH,
        help_text="The person's name: the shared one as it was shown, or another",
    )
    person_id = _id_field(
        required=False,
        help_text="Put the faces on this person of the requester, whatever name says",
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if "name" not in attrs and "person_id" not in attrs:
            raise serializers.ValidationError(
                {"name": "Say the name, or the person_id"}, code="required"
            )
        return attrs


class AcceptNameResponse(serializers.Serializer[AcceptedName]):
    person = NamedPersonSerializer()
    face_ids = serializers.ListField(
        child=serializers.IntegerField(),
        help_text="The named faces, the same face in other frames of a burst too",
    )
    previous = FaceLabels(
        many=True,
        help_text=(
            "Each face's people before this request; POST them to "
            "/api/restore-face-labels/ to undo it"
        ),
    )


class RejectNameRequest(SuggestionViewQuery):
    face_ids = _face_ids("Only these faces; every suggested one without it", False)


class RestoreNameRequest(serializers.Serializer[None]):
    face_ids = _face_ids("The faces whose No is taken back", True)


class NameAnswerResponse(serializers.Serializer[None]):
    face_ids = serializers.ListField(child=serializers.IntegerField())
