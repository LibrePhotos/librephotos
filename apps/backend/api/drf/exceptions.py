"""The API exceptions DRF has no class for.

A view signals an error by raising: DRF's own ``ValidationError`` (400),
``ParseError`` (400), ``NotAuthenticated`` (401), ``PermissionDenied`` (403)
or ``NotFound`` (404), or one of the classes here. The exception handler
(``api/views/exception_handler.py``) is the only place that writes an error
body, ``{"errors": [{"field", "message", "code"}]}``. Pass ``code=`` when a
client branches on the error; clients never compare message text. An exception
that sets ``entry_fields`` (a dict of strings) adds those fields to its entry,
such as ``JobAlreadyRunning``'s ``job_id``.
"""

from rest_framework import status
from rest_framework.exceptions import APIException


class Conflict(APIException):
    """409: the request clashes with the current state of the resource."""

    status_code = status.HTTP_409_CONFLICT
    default_detail = "The request conflicts with the current state."
    default_code = "conflict"


class Gone(APIException):
    """410: what the request points at existed once and is gone for good."""

    status_code = status.HTTP_410_GONE
    default_detail = "The resource is no longer available."
    default_code = "gone"


class UpstreamError(APIException):
    """502: a server this one depends on (SMTP, a sidecar) refused or failed."""

    status_code = status.HTTP_502_BAD_GATEWAY
    default_detail = "An upstream service failed."
    default_code = "upstream_error"


class ServiceUnavailable(APIException):
    """503: the server cannot do this right now; retrying later may work."""

    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "The service is temporarily unavailable."
    default_code = "service_unavailable"

    def __init__(
        self,
        detail: str | None = None,
        code: str | None = None,
        retry_after: int | None = None,
    ) -> None:
        super().__init__(detail, code)
        # DRF's exception_handler turns ``wait`` into a Retry-After header.
        self.wait = retry_after


class InsufficientStorage(APIException):
    """507: the server has no room to store the result."""

    status_code = status.HTTP_507_INSUFFICIENT_STORAGE
    default_detail = "Not enough free space on the server."
    default_code = "insufficient_storage"


class EditSuperseded(Conflict):
    """The edit to revert is no longer the latest change of its field."""

    default_detail = (
        "This field was changed again after this edit; reverting it would "
        "discard the later change. Retry with ?force=1 to revert anyway."
    )
    default_code = "edit_superseded"


class JobAlreadyRunning(Conflict):
    """A job of this type is already queued or running for this user.

    Its entry carries the running job's ``job_id``, so a client can follow
    that job instead of reporting an error (``api.jobs.queue.enqueue_job``).
    """

    default_detail = "This job is already running."
    default_code = "job_already_running"

    def __init__(self, job_id: str, job_name: str) -> None:
        super().__init__(f"{job_name} is already running.")
        self.job_id = job_id
        self.entry_fields = {"job_id": job_id}


class QueueBusy(Conflict):
    """A job that rules this start out is running, one the caller cannot open.

    Such as an instance-wide job another user started: unlike
    ``JobAlreadyRunning`` it carries no ``job_id`` to follow.
    """

    default_detail = "Another job is running. Start this one when it has finished."
    default_code = "queue_busy"


class EditMovedOn(Conflict):
    default_detail = "The photo's edit was saved again."
    default_code = "edit_moved_on"

    def __init__(self, message: str, version: int) -> None:
        super().__init__(message)
        self.entry_fields = {"version": str(version)}


class LinkClosed(Conflict):
    default_detail = "The link was revoked; nothing was changed."
    default_code = "link_closed"


class TurnMovedOn(Conflict):
    default_detail = "The photo was turned or edited since it was loaded."
    default_code = "turn_moved_on"

    def __init__(self, message: str, turn_state: str, local_orientation: int) -> None:
        super().__init__(message)
        self.entry_fields = {
            "turn_state": turn_state,
            "local_orientation": str(local_orientation),
        }


class SelectionChanged(Conflict):
    default_detail = "The photos the selection stands for changed."
    default_code = "selection_changed"

    def __init__(
        self, message: str, count: int, snapshot_at: str, snapshot_digest: str
    ) -> None:
        super().__init__(message)
        self.entry_fields = {
            "count": str(count),
            "snapshot_at": snapshot_at,
            "snapshot_digest": snapshot_digest,
        }


class NameConflict(Conflict):
    """Names of the photos to move are taken in the target folder (#352).

    Its entry carries the ``count`` of such photos; the move preview lists them.
    """

    default_detail = "Names are taken in the target folder."
    default_code = "name_conflict"

    def __init__(self, message: str, count: int) -> None:
        super().__init__(message)
        self.entry_fields = {"count": str(count)}


class MovieMovedOn(Conflict):
    default_detail = "The movie was saved again."
    default_code = "movie_moved_on"

    def __init__(self, message: str, version: int) -> None:
        super().__init__(message)
        self.entry_fields = {"version": str(version)}


class PhotoBookMovedOn(Conflict):
    default_detail = "The photo book was saved again."
    default_code = "photo_book_moved_on"

    def __init__(self, message: str, version: int) -> None:
        super().__init__(message)
        self.entry_fields = {"version": str(version)}


class NameTaken(Conflict):
    default_detail = "One of your people has this name already."
    default_code = "name_taken"

    def __init__(self, person_id: int, name: str) -> None:
        super().__init__()
        self.entry_fields = {"existing_person": {"id": person_id, "name": name}}


class ExportRunning(Conflict):
    default_detail = "The movie is being exported."
    default_code = "export_running"


class ClipsMissing(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Some clips are not in the library any more."
    default_code = "clips_missing"

    def __init__(self, clip_ids: list[str]) -> None:
        super().__init__(
            f"These clips are not in the library any more: {', '.join(clip_ids)}."
        )
        self.entry_fields = {"clip_ids": ",".join(clip_ids)}
