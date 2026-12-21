import uuid
from collections.abc import Sequence
from typing import Any, TypeVar

from django.db import transaction
from django.db.models import QuerySet
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import filters, mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer

from api.accounts.user_locks import lock_account
from api.albums.covers import attach_nested_covers
from api.drf.exceptions import ServiceUnavailable
from api.drf.pagination import DefaultPagination
from api.drf.params import parse_body, parse_query
from api.drf.request_user import request_user
from api.jobs.queue import enqueue_task
from api.metadata import edits
from api.models import Tag
from api.models.tag_tree import (
    TagTree,
    attach_tree_counts,
    nested_tags,
    subtree_photos,
    take_children,
)
from api.models.user import User
from api.serializers.tag import (
    GroupedTagPhotosSerializer,
    SmartTagReviewRequest,
    SmartTagSerializer,
    SmartTagSuggestionsQuery,
    SmartTagSuggestionsSerializer,
    TagCreateRequest,
    TagListQuery,
    TagListSerializer,
    TagMergeRequest,
    TagPhotosRequest,
    TagRemoveRequest,
    TagRemoveResponse,
    TagSerializer,
)
from api.smart_tags import suggestions as smart_suggestions
from api.smart_tags.apply import apply_smart_tags
from api.smart_tags.training import smart_tag_of
from api.views.albums import _with_photo_summary_relations
from api.views.custom_api_view import CoverPhotosMixin
from api.views.mixins import PartialUpdateModelMixin
from api.views.photos import _get_photo_filter_kwargs
from api.views.tag_edits import (
    check_parent,
    link_photos,
    owned_photos,
    resolve_photos,
    unlink_photos,
)

_Row = TypeVar("_Row")


@extend_schema_view(
    list=extend_schema(
        parameters=[TagListQuery],
        description=(
            "List the requesting user's tags. Pass photo=<id or image hash> to "
            "only get the tags attached to that photo."
        ),
    )
)
class TagViewSet(
    # The tiles' covers come from the same photos the detail action serves:
    # a tile must not cover itself with a trashed photo whose file is gone.
    CoverPhotosMixin[Tag],
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    PartialUpdateModelMixin[Tag],
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """List, create, rename, delete and merge user-defined tags.

    Every queryset is scoped to ``request.user``: another account's tag id has
    to behave exactly like an id that does not exist.
    """

    serializer_class = TagSerializer
    pagination_class = DefaultPagination
    permission_classes = [IsAuthenticated]
    filter_backends = (filters.SearchFilter,)
    search_fields = ["name"]

    def get_queryset(self) -> QuerySet[Tag]:
        user = self.request.user
        if not isinstance(user, User):
            return Tag.objects.none()

        queryset = Tag.objects.owned_by(user)

        if self.action == "list":
            # "Tags of this photo" on the list only: on a tag album's detail
            # ?photo=true is the Photos media filter, and reading it as an
            # image hash 404'd the album.
            photo = parse_query(self.request, TagListQuery).get("photo")
            if photo:
                queryset = queryset.filter(
                    **{
                        f"photos__{field}": value
                        for field, value in _get_photo_filter_kwargs(photo).items()
                    }
                ).distinct()

        return queryset.order_by("name")

    def get_serializer_class(
        self,
    ) -> (
        type[TagListSerializer] | type[GroupedTagPhotosSerializer] | type[TagSerializer]
    ):
        if self.action == "list":
            return TagListSerializer
        if self.action == "retrieve":
            return GroupedTagPhotosSerializer
        return TagSerializer

    @extend_schema(
        description=(
            "Create a tag. A name the account already uses answers with the "
            "existing tag instead of failing, so a client that cannot see the "
            "whole (paginated) tag list still ends up with one tag."
        ),
        responses={200: TagSerializer, 201: TagSerializer},
    )
    def create(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        name = parse_body(request, TagCreateRequest)["name"]
        existing = Tag.objects.owned_by(request_user(request)).filter(name=name).first()
        if existing is not None:
            return Response(TagSerializer(existing).data)
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer: BaseSerializer[Tag]) -> None:
        user = request_user(self.request)
        with transaction.atomic():
            if "parent" in serializer.validated_data:
                check_parent(user, None, serializer.validated_data["parent"])
            serializer.save(owner=user)

    def paginate_queryset(
        self, queryset: QuerySet[Tag, _Row] | Sequence[_Row]
    ) -> list[_Row] | None:
        page = super().paginate_queryset(queryset)
        if page is not None and self.action == "list":
            tags = [row for row in page if isinstance(row, Tag)]
            tree = TagTree.of(request_user(self.request))
            of_photo = bool(parse_query(self.request, TagListQuery).get("photo"))
            attach_tree_counts(tags, tree, totals=not of_photo)
            if not of_photo:
                attach_nested_covers(tags, "cover_photos", nested_tags(tags, tree))
        return page

    @staticmethod
    def _lock_tags(user: User, pks: list[int]) -> None:
        locked = set(
            Tag.objects.owned_by(user)
            .select_for_update()
            .filter(pk__in=pks)
            .order_by("pk")
            .values_list("pk", flat=True)
        )
        if locked != set(pks):
            raise NotFound()

    @staticmethod
    def _photo_ids(tag: Tag) -> list[uuid.UUID]:
        return list(tag.photos.values_list("pk", flat=True))

    def perform_update(self, serializer: BaseSerializer[Tag]) -> None:
        tag = serializer.instance
        assert tag is not None
        user = request_user(self.request)
        changes = dict(serializer.validated_data)
        with transaction.atomic():
            if "parent" in changes:
                check_parent(user, tag.pk, changes["parent"])
            self._lock_tags(user, [tag.pk])
            old_name = (
                Tag.objects.filter(pk=tag.pk).values_list("name", flat=True).get()
            )
            for field, value in changes.items():
                setattr(tag, field, value)
            if changes:
                tag.save(update_fields=list(changes))
            tag.refresh_from_db(fields=["photo_count"])
            photo_ids = self._photo_ids(tag) if tag.name != old_name else []
        if photo_ids:
            edits.tags_changed(user, photo_ids, [old_name, tag.name])

    def perform_destroy(self, instance: Tag) -> None:
        user = request_user(self.request)
        with transaction.atomic():
            lock_account(user)
            children = list(instance.children.values_list("pk", flat=True))
            self._lock_tags(user, [instance.pk, *children])
            instance.refresh_from_db(fields=["name", "parent"])
            photo_ids = self._photo_ids(instance)
            name = instance.name
            instance.children.update(parent_id=instance.parent_id)
            instance.delete()
        edits.tags_changed(user, photo_ids, [name])

    def retrieve(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        tag = self.get_object()
        tree = TagTree.of(request_user(request))
        attach_tree_counts([tag], tree)
        photos = _with_photo_summary_relations(
            subtree_photos(tree, tag.pk).order_by("-exif_timestamp")
        )
        serializer = GroupedTagPhotosSerializer(
            tag, context={"request": request, "tree": tree, "photos": photos}
        )
        return Response({"results": serializer.data})

    @extend_schema(
        description=(
            "Attach photos to this tag: either an explicit `photos` list of "
            "ids/image hashes, or `select_all: true` with the `query` "
            "describing the photoset on screen and optional `excluded_hashes`."
        ),
        request=TagPhotosRequest,
        responses={200: TagSerializer},
    )
    @action(detail=True, methods=["post"], url_path="add")
    def add_photos(self, request: Request, pk: str | None = None) -> Response:
        tag = self.get_object()
        photos = resolve_photos(request, parse_body(request, TagPhotosRequest))

        with transaction.atomic():
            self._lock_tags(request_user(request), [tag.pk])
            tag.refresh_from_db(fields=["name"])
            linked = link_photos(tag.photos.add, photos)
            smart_suggestions.forget_verdicts(tag, linked)
        edits.tags_changed(request_user(request), linked, [tag.name])
        return Response(TagSerializer(tag).data)

    @extend_schema(
        description=(
            "Detach photos from this tag, and with `include_descendants` from "
            "every tag inside it. Takes the same explicit `photos` list or "
            "`select_all` payload as the add action. `removed` lists the "
            "photos each tag lost, for an explicit `photos` list only; "
            "`removed_count` is the number of photos that lost a link."
        ),
        request=TagRemoveRequest,
        responses={200: TagRemoveResponse},
    )
    @action(detail=True, methods=["post"], url_path="remove")
    def remove_photos(self, request: Request, pk: str | None = None) -> Response:
        tag = self.get_object()
        data = parse_body(request, TagRemoveRequest)
        photos = resolve_photos(request, data)

        user = request_user(request)
        with transaction.atomic():
            scope = self._lock_scope(user, tag, data["include_descendants"])
            removed = unlink_photos(scope, photos)
            for scoped, photo_ids in removed.items():
                smart_suggestions.reject(scoped, photo_ids)
        for scoped, photo_ids in removed.items():
            edits.tags_changed(user, photo_ids, [scoped.name])
        answer = [
            {"tag": scoped.pk, "photos": photo_ids}
            for scoped, photo_ids in removed.items()
        ]
        return Response(
            {
                **TagSerializer(tag).data,
                "removed": [] if data["select_all"] else answer,
                "removed_count": len({pk for ids in removed.values() for pk in ids}),
            }
        )

    def _lock_scope(
        self, user: User, tag: Tag, include_descendants: bool
    ) -> Sequence[Tag]:
        pks = [tag.pk]
        if include_descendants:
            lock_account(user)
            pks = sorted(TagTree.of(user).subtree(tag.pk)) or [tag.pk]
        self._lock_tags(user, pks)
        tag.refresh_from_db(fields=["name"])
        nested = Tag.objects.owned_by(user).filter(pk__in=pks).exclude(pk=tag.pk)
        return [tag, *nested.order_by("pk")]

    @extend_schema(
        description=(
            "Merge another tag into this one: its photos move over and the "
            "merged tag is deleted."
        ),
        request=TagMergeRequest,
        responses={200: TagSerializer},
    )
    @action(detail=True, methods=["post"], url_path="merge")
    def merge(self, request: Request, pk: str | None = None) -> Response:
        tag = self.get_object()
        source_id = parse_body(request, TagMergeRequest)["tag"]
        source = (
            Tag.objects.owned_by(request_user(request)).filter(pk=source_id).first()
        )
        if source is None:
            raise NotFound()
        if source.pk == tag.pk:
            raise ValidationError("A tag cannot be merged into itself")

        with transaction.atomic():
            lock_account(request_user(request))
            tree = TagTree.of(request_user(request))
            moved = {tag.pk, *tree.children.get(source.pk, ())}
            self._lock_tags(request_user(request), [source.pk, *moved])
            tag.refresh_from_db(fields=["name"])
            source.refresh_from_db(fields=["name"])
            take_children(tree, tag, source)
            photo_ids = link_photos(tag.photos.add, source.photos.all())
            source.delete()
        edits.tags_changed(request_user(request), photo_ids, [source.name, tag.name])
        return Response(TagSerializer(tag).data)

    @extend_schema(
        description=(
            "The tag's smart settings: whether it adds matching photos on its "
            "own, from which probability, and how many photos it learned from."
        ),
        request=SmartTagSerializer,
        responses={200: SmartTagSerializer},
        methods=["GET", "PATCH"],
    )
    @action(detail=True, methods=["get", "patch"], url_path="smart")
    def smart(self, request: Request, pk: str | None = None) -> Response:
        tag = self.get_object()
        smart = smart_tag_of(tag)
        if request.method == "GET":
            return Response(SmartTagSerializer(smart).data)
        serializer = SmartTagSerializer(smart, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            self._lock_tags(request_user(request), [tag.pk])
            serializer.save()
        transaction.on_commit(lambda: enqueue_task(apply_smart_tags, tag.owner))
        return Response(SmartTagSerializer(smart_tag_of(tag)).data)

    @extend_schema(
        parameters=[SmartTagSuggestionsQuery],
        description=(
            "Photos that look like this tag's photos and are not in it yet, "
            "best first. `calibrated` scores are probabilities; otherwise the "
            "tag has too few photos to learn from and scores only rank."
        ),
        responses={200: SmartTagSuggestionsSerializer, 503: None},
    )
    @action(detail=True, methods=["get"], url_path="suggestions")
    def suggestions(self, request: Request, pk: str | None = None) -> Response:
        tag = self.get_object()
        count = parse_query(request, SmartTagSuggestionsQuery)["count"]
        try:
            found = smart_suggestions.suggest(tag, count)
        except smart_suggestions.RankingUnavailableError as error:
            raise ServiceUnavailable(str(error)) from error
        return Response(
            {
                "calibrated": found.calibrated,
                "results": [
                    {
                        "image_hash": item.photo.image_hash,
                        "video": item.photo.video,
                        "score": item.score,
                    }
                    for item in found.items
                ],
            }
        )

    @extend_schema(
        description=(
            "Answer suggestions: `confirmed` photos join the tag, `rejected` "
            "ones leave it and are never added to it on its own. Ids or "
            "image hashes."
        ),
        request=SmartTagReviewRequest,
        responses={200: SmartTagSerializer},
    )
    @action(detail=True, methods=["post"], url_path="review")
    def review(self, request: Request, pk: str | None = None) -> Response:
        tag = self.get_object()
        data = parse_body(request, SmartTagReviewRequest)
        confirmed = owned_photos(request, data["confirmed"])
        rejected = owned_photos(request, data["rejected"])
        smart_suggestions.review(tag, request_user(request), confirmed, rejected)
        return Response(SmartTagSerializer(smart_tag_of(tag)).data)
