import logging
from collections.abc import Collection
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import QuerySet
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response

from api.accounts.user_locks import lock_users
from api.drf.exceptions import Conflict
from api.drf.pagination import DefaultPagination
from api.drf.params import parse_body
from api.drf.request_user import request_user
from api.faces.name_matching import request_name_matching
from api.models import NameShare, PersonGroup, User
from api.models.user import get_deleted_user
from api.serializers.name_share import (
    CreateNameShareRequest,
    NameShareSerializer,
    UpdateNameShareRequest,
)

logger = logging.getLogger(__name__)

NOT_FOUND = "No such name share"


def _recipient(user: User, recipient_id: int) -> User:
    if recipient_id == user.pk:
        raise ValidationError(
            {"recipient_id": "You cannot share your names with yourself"}
        )
    others = User.objects.filter(is_active=True).exclude(pk=get_deleted_user().pk)
    recipient = others.filter(pk=recipient_id).first()
    if recipient is None:
        raise ValidationError({"recipient_id": "No such user"})
    return recipient


def _refuse_a_second_share(user: User, recipient: User) -> None:
    if NameShare.objects.owned_by(user).filter(recipient=recipient).exists():
        raise Conflict(
            "Your names are already shared with this user",
            code="names_already_shared",
        )


def _covers(share: NameShare, everyone: bool, group_ids: set[int]) -> bool:
    if share._state.adding or share.everyone != everyone:
        return False
    return set(share.groups.values_list("pk", flat=True)) == group_ids


def _set_covered(
    share: NameShare, everyone: bool, groups: Collection[PersonGroup]
) -> None:
    if everyone == bool(groups):
        raise ValidationError({"group_ids": "Choose everyone or at least one group"})
    asked = {group.pk for group in groups}
    if _covers(share, everyone, asked):
        return
    request_name_matching([share.recipient_id])
    own = PersonGroup.objects.owned_by(share.owner).filter(pk__in=asked)
    kept = own.order_by("pk").select_for_update(no_key=True)
    if set(kept.values_list("pk", flat=True)) != asked:
        raise ValidationError({"group_ids": "No such group"})
    share.everyone = everyone
    share.save(update_fields=None if share._state.adding else ["everyone"])
    share.groups.set(asked)


class NameShareViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = (IsAuthenticated,)
    serializer_class = NameShareSerializer
    pagination_class = DefaultPagination

    def get_queryset(self) -> QuerySet[NameShare]:
        if getattr(self, "swagger_fake_view", False):
            return NameShare.objects.none()
        return (
            NameShare.objects.involving(request_user(self.request))
            .select_related("owner", "recipient")
            .prefetch_related("groups")
            .order_by("created_at", "id")
        )

    def _share(self, pk: str | int | None) -> NameShare:
        if pk is None:
            raise NotFound(NOT_FOUND)
        try:
            return self.get_queryset().get(pk=pk)
        except NameShare.DoesNotExist, ValueError, TypeError, OverflowError:
            raise NotFound(NOT_FOUND)

    @extend_schema(request=CreateNameShareRequest, responses={201: NameShareSerializer})
    def create(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        user = request_user(request)
        data = parse_body(request, CreateNameShareRequest)
        recipient = _recipient(user, data["recipient_id"])
        _refuse_a_second_share(user, recipient)
        share = NameShare(owner=user, recipient=recipient)
        try:
            with transaction.atomic():
                lock_users([user.pk, recipient.pk])
                _set_covered(share, data["everyone"], data["group_ids"])
        except IntegrityError:
            _refuse_a_second_share(user, recipient)
            raise ValidationError({"recipient_id": "No such user"})
        logger.info("User %s shared face names with user %s", user.pk, recipient.pk)
        return Response(
            self.get_serializer(self._share(share.pk)).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(request=UpdateNameShareRequest, responses=NameShareSerializer)
    def partial_update(self, request: Request, pk: str | None = None) -> Response:
        user = request_user(request)
        share = self._share(pk)
        if share.owner_id != user.pk:
            raise NotFound(NOT_FOUND)
        data = parse_body(request, UpdateNameShareRequest)
        if data:
            everyone = data.get("everyone", "group_ids" not in data)
            groups = [] if everyone else data.get("group_ids", [])
            try:
                with transaction.atomic():
                    lock_users([share.owner_id, share.recipient_id])
                    share.refresh_from_db(fields=["everyone"])
                    _set_covered(share, everyone, groups)
            except NameShare.DoesNotExist:
                raise NotFound(NOT_FOUND)
        return Response(self.get_serializer(self._share(share.pk)).data)

    @extend_schema(responses={204: None})
    def destroy(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        user = request_user(request)
        share = self._share(kwargs.get("pk"))
        share_id = share.pk
        with transaction.atomic():
            lock_users([share.owner_id, share.recipient_id])
            request_name_matching([share.recipient_id])
            share.delete()
        logger.info("User %s ended name share %s", user.pk, share_id)
        return Response(status=status.HTTP_204_NO_CONTENT)
