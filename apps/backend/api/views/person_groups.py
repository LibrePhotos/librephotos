"""Person groups (#1126): list, create, rename and delete them.

Which people a group holds is set from the person's side,
``PUT /api/persons/<id>/groups/`` (``PersonViewSet.groups``).
"""

from typing import Any

from django.db import IntegrityError
from django.db.models import QuerySet
from django.db.models.functions import Lower
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response

from api.drf.pagination import DefaultPagination
from api.drf.request_user import request_user
from api.faces.groups import create_person_group, delete_person_group
from api.faces.labels import PersonGoneError
from api.models import PersonGroup, User
from api.serializers.person_group import (
    CreatePersonGroupRequest,
    PersonGroupSerializer,
    with_person_group_relations,
)
from api.views.mixins import PartialUpdateModelMixin


class PersonGroupViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    PartialUpdateModelMixin[PersonGroup],
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """The requester's groups of people, by name. Deleting one keeps its people.

    Another user's group id behaves exactly like one that does not exist.
    """

    serializer_class = PersonGroupSerializer
    pagination_class = DefaultPagination
    permission_classes = [IsAuthenticated]

    def get_queryset(self) -> QuerySet[PersonGroup]:
        user = self.request.user
        if not isinstance(user, User):
            return PersonGroup.objects.none()
        return with_person_group_relations(PersonGroup.objects.owned_by(user)).order_by(
            Lower("name"), "pk"
        )

    @extend_schema(
        request=CreatePersonGroupRequest, responses={201: PersonGroupSerializer}
    )
    def create(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        serializer = CreatePersonGroupRequest(
            data=request.data, context=self.get_serializer_context()
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        people = data.get("person_ids", [])
        try:
            group = create_person_group(request_user(request), data["name"], people)
        except PersonGoneError:
            raise ValidationError({"person_ids": "No such person"})
        except IntegrityError:
            raise ValidationError({"name": "This group exists already"}, code="unique")
        answer = self.get_serializer(self.get_queryset().get(pk=group.pk))
        return Response(answer.data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance: PersonGroup) -> None:
        delete_person_group(instance)
