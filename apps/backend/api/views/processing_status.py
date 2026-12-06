from drf_spectacular.utils import extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.drf.params import parse_body
from api.drf.request_user import request_user
from api.jobs.preparation import library_preparation, start_recognition
from api.jobs.processing_status import (
    processing_status,
    retry_unmatched_faces,
    start_stage,
)
from api.serializers.job import JobStartedResponseSerializer
from api.serializers.preparation import LibraryPreparationSerializer
from api.serializers.processing_status import (
    ProcessingStatusSerializer,
    RunProcessingStageRequest,
)


class ProcessingStatusView(APIView):
    """What each processing stage that is turned on still has to do in the
    caller's library: photos without a big thumbnail, things, search
    embedding, place (with a position), face scan or text, faces without
    recognition data (and apart from them the faces the face model found no
    face in), photos without a generated caption. Only the caller's own
    photos and jobs, staff included.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(responses=ProcessingStatusSerializer)
    def get(self, request: Request, format: str | None = None) -> Response:
        status = processing_status(request_user(request))
        return Response(ProcessingStatusSerializer(status).data)


class LibraryPreparationView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        description="What is still being done before the caller's photos can be "
        "seen and found: reading the library, downloading the models once, "
        "recognising the photos, and whether new photos appear by themselves. Reads "
        "job rows and one record of the watch only, so it can be polled.",
        responses=LibraryPreparationSerializer,
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        preparation = library_preparation(request_user(request))
        return Response(LibraryPreparationSerializer(preparation).data)

    @extend_schema(
        description="Download the missing models again, then recognise the caller's "
        "photos that are left: what a scan queues at its end. 409 "
        "``job_already_running`` while one of these jobs runs.",
        request=None,
        responses=JobStartedResponseSerializer,
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        return start_recognition(request_user(request))


class RunProcessingStageView(APIView):
    """Start the job that catches a processing stage up, on the caller's photos.

    The same job its own trigger or the scan's follow-ups start, for what is
    left only. 403 (``stage_off``) while the stage is turned off, 400
    (``no_files_to_scan``) when no photo without a thumbnail has a file to
    read, 409 ``job_already_running`` with the running job's ``job_id``.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=RunProcessingStageRequest, responses=JobStartedResponseSerializer
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        stage = parse_body(request, RunProcessingStageRequest)["stage"]
        return start_stage(request_user(request), stage)


class RetryUnmatchedFacesView(APIView):
    """Try again: ask the face model about the caller's unmatched faces (#2888).

    Generate Face Embeddings leaves a face alone once the face model found no
    face in its box. This clears that mark on the caller's own faces and
    starts the face recognition data's job, as Run now does. 403
    (``stage_off``) while face detection is off, 409 ``job_already_running``
    with the running job's ``job_id``.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        return retry_unmatched_faces(request_user(request))
