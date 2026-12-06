from typing import Any
from uuid import UUID

from django.core.cache import cache
from django.db.models import Case, F, Q, QuerySet, Value, When
from drf_spectacular.utils import OpenApiParameter, OpenApiTypes, extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.drf.params import parse_query
from api.drf.request_user import request_user, scope_user
from api.models import Photo
from api.search.filters import SemanticSearchFilter
from api.search.metadata_filter import MetadataFilterQuery, metadata_values
from api.search.ranked import MAX_RESULTS, RankedSearch, ranked_photo_ids
from api.search.similarity import photo_embedding
from api.search.term_examples import get_search_term_examples
from api.serializers.photos import (
    GroupedPhotosSerializer,
    PhotoSummarySerializer,
    SearchResultsSerializer,
    with_photo_summary_relations,
)
from api.serializers.PhotosGroupedByDate import get_photos_ordered_by_date
from api.serializers.search import (
    MetadataValuesQuery,
    MetadataValuesSerializer,
    SearchListQuery,
    SearchTermExamplesSerializer,
)
from api.sharing.grants import LIBRARY_GRANTS
from api.sharing.library_search import LibrarySearch
from api.views.custom_api_view import ListViewSet

# The date of the undated group in search results. The other grouped lists send
# null, but the web and mobile search schemas require a string here, and null
# would fail the whole search in mobile apps already installed. Switch to null
# once a mobile release that accepts it has shipped.
LEGACY_UNDATED_DATE = "No timestamp"

SIZE_SORT_LIMIT = 1000

SIZE_SORT_ORDERINGS: dict[str, tuple[str, ...]] = {
    "largest": ("-size", "-exif_timestamp", "pk"),
    "smallest": ("size", "-exif_timestamp", "pk"),
}


def _in_rank_order(matches: QuerySet[Photo], ranked: list[UUID]) -> list[Photo]:
    rank = {pk: i for i, pk in enumerate(ranked)}
    return sorted(
        matches, key=lambda photo: (rank.get(photo.pk, len(rank)), -_taken(photo))
    )


def _ranked_matches(
    own: QuerySet[Photo], libraries: LibrarySearch, ranked: list[UUID]
) -> QuerySet[Photo]:
    shared = libraries.photos()
    if shared is None:
        return own.filter(pk__in=ranked)
    reachable = Q(pk__in=own.values("pk")) | Q(pk__in=shared.values("pk"))
    return with_photo_summary_relations(Photo.objects.filter(reachable, pk__in=ranked))


def _ranked_search(
    search: RankedSearch,
    own: QuerySet[Photo],
    text: str,
    language: str,
    similar: Photo | None,
) -> tuple[list[UUID], QuerySet[Photo]]:
    if similar is None and not text:
        return [], own
    if similar is not None and search.like is None and not text:
        return [], own.none()
    ranked = ranked_photo_ids(search, own, text, language)
    if similar is not None:
        ranked = [pk for pk in ranked if pk != similar.pk]
    return ranked, _ranked_matches(own, search.libraries, ranked)


def _taken(photo: Photo) -> float:
    return photo.exif_timestamp.timestamp() if photo.exif_timestamp else 0.0


def _size_answer(
    matches: QuerySet[Photo], sort: str, context: dict[str, object]
) -> Response:
    queryset = _size_sorted(matches, sort)
    serializer = PhotoSummarySerializer(
        queryset[:SIZE_SORT_LIMIT], many=True, context=context
    )
    return Response({"results": serializer.data, "count": queryset.count()})


def _size_sorted(queryset: QuerySet[Photo], sort: str) -> QuerySet[Photo]:
    unknown_size_last = Case(When(size=0, then=Value(1)), default=Value(0))
    return queryset.order_by(unknown_size_last, *SIZE_SORT_ORDERINGS[sort])


class SearchListViewSet(ListViewSet):
    """Every match in one answer: grouped by date, or the semantic top k."""

    permission_classes = (IsAuthenticated,)
    serializer_class = GroupedPhotosSerializer
    pagination_class = None
    filter_backends = (SemanticSearchFilter,)

    search_fields = [
        "search_instance__search_captions",
        "search_instance__search_location",
        "tags__name",
        "exif_timestamp",
    ]

    def get_queryset(self) -> QuerySet[Photo]:
        return Photo.visible.owned_by(scope_user(self.request)).order_by(
            "-exif_timestamp"
        )

    @extend_schema(
        parameters=[
            OpenApiParameter("video", OpenApiTypes.BOOL),
            OpenApiParameter("photo", OpenApiTypes.BOOL),
            OpenApiParameter("is_screenshot", OpenApiTypes.BOOL),
            OpenApiParameter("is_document", OpenApiTypes.BOOL),
            SearchListQuery,
            MetadataFilterQuery,
        ],
        description=(
            "Search photos and videos. Pass video=true to return only videos "
            "or photo=true to return only photos. The structured filters "
            "(camera, lens, exposure ranges, rating, capture days, location, "
            "file type, people) narrow the results with or without a search "
            "term; a bad value is a 400 naming the parameter. With semantic "
            "search on (the user's semantic_search_topk), results is a flat "
            "list of photo summaries, the best matches first: a year, month "
            "or season, a named person or a place in the words narrows the "
            "results, and the rest is matched both as words (weighted by "
            "where they appear) and by meaning, fused by rank; sort=newest or "
            "sort=oldest orders the same matches by date. sort=largest or "
            "sort=smallest answers a flat list by file size, whatever the "
            f"semantic setting: at most the {SIZE_SORT_LIMIT} largest or smallest matches, "
            "with count, the number of all matches; a photo of unknown size "
            "comes last. With semantic search on, filters without words answer "
            f"count too, and at most {MAX_RESULTS} photos."
        ),
        responses=SearchResultsSerializer,
    )
    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        user = request_user(request)
        query = parse_query(request, SearchListQuery)
        sort = query["sort"]
        photos = with_photo_summary_relations(Photo.visible.owned_by(user))
        search_filter = SemanticSearchFilter()
        libraries = search_filter.library_search(request)
        context: dict[str, object] = {
            "request": request,
            LIBRARY_GRANTS: libraries.lookup(user),
        }
        similar: Photo | None = query["similar_to"]
        if user.semantic_search_topk == 0 and similar is None:
            return self._grouped(photos, sort, context, libraries)
        own = search_filter.structured_queryset(request, photos)
        text = query["search"].strip()
        search = RankedSearch(
            user,
            libraries,
            photo_embedding(similar) if similar is not None else None,
        )
        ranked, matches = _ranked_search(search, own, text, query["language"], similar)
        if sort in SIZE_SORT_ORDERINGS:
            return _size_answer(matches, sort, context)
        if sort in ("newest", "oldest") or not (text or similar):
            taken = F("exif_timestamp")
            by_date = (
                taken.asc(nulls_last=True)
                if sort == "oldest"
                else taken.desc(nulls_last=True)
            )
            ordered = list(matches.order_by(by_date, "pk")[:MAX_RESULTS])
        else:
            ordered = _in_rank_order(matches, ranked)
        serializer = PhotoSummarySerializer(ordered, many=True, context=context)
        answer: dict[str, object] = {"results": serializer.data}
        if not (text or similar):
            capped = len(ordered) == MAX_RESULTS
            answer["count"] = matches.count() if capped else len(ordered)
        return Response(answer)

    def _grouped(
        self,
        photos: QuerySet[Photo],
        sort: str,
        context: dict[str, object],
        libraries: LibrarySearch,
    ) -> Response:
        if sort in SIZE_SORT_ORDERINGS:
            matches = self._with_libraries(libraries, self.filter_queryset(photos))
            return _size_answer(matches, sort, context)
        ordering = "exif_timestamp" if sort == "oldest" else "-exif_timestamp"
        queryset = self._with_libraries(
            libraries, self.filter_queryset(photos.order_by(ordering))
        ).order_by(ordering)
        grouped_photos = get_photos_ordered_by_date(
            queryset, undated_date=LEGACY_UNDATED_DATE
        )
        serializer = GroupedPhotosSerializer(grouped_photos, many=True, context=context)
        return Response({"results": serializer.data})

    def _with_libraries(
        self, libraries: LibrarySearch, own: QuerySet[Photo]
    ) -> QuerySet[Photo]:
        """``own`` matches plus the matches in the libraries the requester
        shows in their timeline, under each owner's rules (#2731)."""
        shared = libraries.word_matches()
        if shared is None:
            return own
        return with_photo_summary_relations(
            Photo.objects.filter(
                Q(pk__in=own.values("pk")) | Q(pk__in=shared.values("pk"))
            )
        )


class MetadataValuesView(APIView):
    """The cameras, makers or lenses of the requester's photos, for the
    suggestions of the search filters: each distinct value with its photo
    count, most photos first, in one answer (a library has few)."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(parameters=[MetadataValuesQuery], responses=MetadataValuesSerializer)
    def get(self, request: Request) -> Response:
        field = parse_query(request, MetadataValuesQuery)["field"]
        return Response({"results": metadata_values(request_user(request), field)})


SEARCH_TERM_EXAMPLES_CACHE_SECONDS = 60 * 60 * 2


class SearchTermExamples(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(responses=SearchTermExamplesSerializer)
    def get(self, request: Request, format: str | None = None) -> Response:
        # The examples are built from the caller's own photos, people and places,
        # so the cache is keyed on the user. cache_page + vary_on_cookie keyed
        # it on the request instead, which says nothing about who a
        # header-authenticated client is.
        user = request_user(request)
        cache_key = f"search_term_examples:{user.pk}"
        search_term_examples = cache.get(cache_key)
        if search_term_examples is None:
            search_term_examples = get_search_term_examples(user)
            cache.set(
                cache_key, search_term_examples, SEARCH_TERM_EXAMPLES_CACHE_SECONDS
            )
        return Response({"results": search_term_examples})
