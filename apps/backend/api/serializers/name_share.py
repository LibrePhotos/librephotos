from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from api.models import NameShare, PersonGroup, User
from api.serializers.fields import MAX_ID
from api.serializers.person_group import OwnedPersonGroupField
from api.serializers.simple import SimpleUserSerializer


class SharedNameGroupSerializer(serializers.ModelSerializer):
    class Meta:
        model = PersonGroup
        fields = ("id", "name")


class NameShareSerializer(serializers.ModelSerializer):
    owner = SimpleUserSerializer(read_only=True)
    recipient = SimpleUserSerializer(read_only=True)
    everyone = serializers.SerializerMethodField(
        help_text="Whether every named person is shared; null for the recipient"
    )
    groups = serializers.SerializerMethodField(
        help_text="The shared person groups; null for the recipient"
    )

    class Meta:
        model = NameShare
        fields = ("id", "owner", "recipient", "everyone", "groups", "created_at")
        read_only_fields = fields

    def _is_owner(self, obj: NameShare) -> bool:
        user = getattr(self.context.get("request"), "user", None)
        return isinstance(user, User) and obj.owner_id == user.pk

    def get_everyone(self, obj: NameShare) -> bool | None:
        return obj.everyone if self._is_owner(obj) else None

    @extend_schema_field(SharedNameGroupSerializer(many=True, allow_null=True))
    def get_groups(self, obj: NameShare) -> list[dict[str, object]] | None:
        if not self._is_owner(obj):
            return None
        groups = sorted(obj.groups.all(), key=lambda group: group.name.casefold())
        return [{"id": group.pk, "name": group.name} for group in groups]


class CreateNameShareRequest(serializers.Serializer[None]):
    recipient_id = serializers.IntegerField(min_value=1, max_value=MAX_ID)
    everyone = serializers.BooleanField(default=False)
    group_ids = OwnedPersonGroupField(many=True, default=list)


class UpdateNameShareRequest(serializers.Serializer[None]):
    everyone = serializers.BooleanField(required=False)
    group_ids = OwnedPersonGroupField(many=True, required=False)
