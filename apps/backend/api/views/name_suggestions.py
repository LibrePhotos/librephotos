from typing import Any

from django.db.models import Count
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.drf.exceptions import NameTaken
from api.drf.params import parse_body, parse_query
from api.drf.request_user import request_user
from api.faces.name_answers import (
    Answer,
    ClusterLabelError,
    NameTakenError,
    NoSuchPersonError,
    NotSuggestedError,
    accept_name,
    people_by_name,
    reject_name,
    restore_name,
)
from api.faces.shared_names import SuggestionView, live_suggestions
from api.models import Person, User
from api.models.person import normalize_person_name
from api.serializers.fields import MAX_ID
from api.serializers.name_suggestion import (
    AcceptNameRequest,
    AcceptNameResponse,
    NameAnswerResponse,
    NameSuggestionListResponse,
    RejectNameRequest,
    RestoreNameRequest,
    SuggestionViewQuery,
)


def _view(data: dict[str, Any]) -> SuggestionView:
    return SuggestionView(data["analysis_method"], data["min_confidence"])


def _name_or_person(data: dict[str, Any]) -> str | int:
    target: str | int = data["person_id"] if "person_id" in data else data["name"]
    return target


def _no_such_name() -> NotFound:
    return NotFound("No such suggested name")


class _AnswerView(APIView):
    permission_classes = (IsAuthenticated,)

    def initial(self, request: Request, *args: Any, **kwargs: Any) -> None:
        super().initial(request, *args, **kwargs)
        if kwargs["source_id"] > MAX_ID:
            raise _no_such_name()


def _suggested_names(user: User, view: SuggestionView) -> list[dict[str, object]]:
    live = live_suggestions(user, view).values("source_person")
    counts = dict(
        live.annotate(faces=Count("pk")).values_list("source_person", "faces")
    )
    if not counts:
        return []
    own = people_by_name(user)
    sources = Person.objects.filter(pk__in=counts).select_related("cluster_owner")
    rows: list[dict[str, object]] = [
        {
            "id": source.pk,
            "name": source.name,
            "from": source.cluster_owner,
            "face_count": counts[source.pk],
            "existing_person": own.get(normalize_person_name(source.name)),
        }
        for source in sources.order_by("name", "pk")
    ]
    return sorted(rows, key=lambda row: -counts[int(str(row["id"]))])


class NameSuggestionsView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        parameters=[SuggestionViewQuery], responses=NameSuggestionListResponse
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        view = _view(parse_query(request, SuggestionViewQuery))
        rows = _suggested_names(request_user(request), view)
        return Response(NameSuggestionListResponse({"results": rows}).data)


class AcceptNameView(_AnswerView):
    @extend_schema(
        request=AcceptNameRequest,
        responses={
            200: AcceptNameResponse,
            409: OpenApiResponse(
                description="name_taken: one of the requester's people has this name;"
                " the entry's existing_person says who"
            ),
        },
    )
    def post(self, request: Request, source_id: int) -> Response:
        data = parse_body(request, AcceptNameRequest)
        answer = Answer(_name_or_person(data), data.get("face_ids"))
        try:
            accepted = accept_name(
                request_user(request), source_id, _view(data), answer
            )
        except NotSuggestedError:
            raise _no_such_name()
        except NoSuchPersonError:
            raise NotFound("No such person")
        except NameTakenError as taken:
            raise NameTaken(taken.person.pk, taken.person.name)
        except ClusterLabelError as error:
            raise ValidationError(
                {"name": f'"{error}" is the label of unnamed faces, not a name'}
            )
        return Response(AcceptNameResponse(accepted).data)


class RejectNameView(_AnswerView):
    @extend_schema(request=RejectNameRequest, responses=NameAnswerResponse)
    def post(self, request: Request, source_id: int) -> Response:
        data = parse_body(request, RejectNameRequest)
        try:
            face_ids = reject_name(
                request_user(request), source_id, _view(data), data.get("face_ids")
            )
        except NotSuggestedError:
            raise _no_such_name()
        return Response({"face_ids": face_ids})


class RestoreNameView(_AnswerView):
    @extend_schema(request=RestoreNameRequest, responses=NameAnswerResponse)
    def post(self, request: Request, source_id: int) -> Response:
        data = parse_body(request, RestoreNameRequest)
        try:
            face_ids = restore_name(request_user(request), source_id, data["face_ids"])
        except NotSuggestedError:
            raise _no_such_name()
        return Response({"face_ids": face_ids})
