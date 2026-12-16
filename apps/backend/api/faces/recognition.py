from __future__ import annotations

import html
import re
from html.parser import HTMLParser
from http import HTTPStatus
from typing import TYPE_CHECKING, Any

import requests
from constance import config as site_config

from api.lazy_import import LazyModule
from api.runtime import sidecars

if TYPE_CHECKING:
    import numpy.typing as npt
    from numpy import float64

if TYPE_CHECKING:
    import numpy as np
else:
    np = LazyModule("numpy")


class _HTMLTextExtractor(HTMLParser):
    """Minimal HTML parser that collects visible text content."""

    def __init__(self) -> None:
        super().__init__()
        self._parts: list[str] = []

    def handle_data(self, data: str) -> None:
        self._parts.append(data)

    def get_text(self) -> str:
        return " ".join(part.strip() for part in self._parts if part.strip())


def _strip_html(text: str) -> str:
    """Strip HTML tags and decode entities, returning plain text."""
    parser = _HTMLTextExtractor()
    parser.feed(text)
    plain = parser.get_text()
    # Collapse extra whitespace left after stripping tags
    plain = re.sub(r"\s+", " ", plain).strip()
    return html.unescape(plain) if plain else text.strip()


def _get_response_preview(response: requests.Response, max_length: int = 500) -> str:
    """Return a trimmed face-service response body preview for error messages.

    HTML responses (e.g. Flask error pages) are converted to plain text so
    the resulting log line is human-readable.
    """
    response_text = response.text.strip()
    if not response_text:
        return "<empty body>"

    content_type = response.headers.get("Content-Type", "")
    if "html" in content_type or response_text.lstrip().startswith("<"):
        response_text = _strip_html(response_text)
        if not response_text:
            return "<empty body>"

    if len(response_text) > max_length:
        truncated_char_count = len(response_text) - max_length
        return (
            f"{response_text[:max_length]}... [truncated {truncated_char_count} chars]"
        )
    return response_text


class FaceModelMissingError(requests.HTTPError):
    pass


def _get_error_detail(response: requests.Response) -> str:
    """Return the most useful error detail from a failed response.

    Prefers the ``error`` field from a JSON body (as returned by the face
    service itself) and falls back to the plain-text preview helper.
    """
    try:
        body = response.json()
        if isinstance(body, dict) and body.get("error"):
            return body["error"]
    except ValueError:
        pass
    return _get_response_preview(response)


def _post_to_face_service(path: str, payload: dict[str, object]) -> dict[str, Any]:
    """POST to the face service and raise errors with response details.

    The sidecar can drop the connection while a scan saturates the box; the
    shared client (api.runtime.sidecars) retries that, so one blip does not fail a
    face and, accumulated, a whole Scan Faces job. Status (HTTP) and body
    (JSON) errors would fail the same way again, and are raised with the URL,
    the status and the sidecar's reply.
    """
    from api.runtime.http_timeouts import FACE

    url = sidecars.sidecar_url("face_recognition", path)
    try:
        response = sidecars.post("face_recognition", path, json=payload, timeout=FACE)
    except requests.HTTPError as exc:
        failed = exc.response
        # raise_for_status always attaches the reply it failed on.
        assert failed is not None
        if failed.status_code == HTTPStatus.FAILED_DEPENDENCY:
            raise FaceModelMissingError(
                f"The face model is not installed: {_get_error_detail(failed)}",
                response=failed,
            ) from exc
        raise requests.HTTPError(
            "Face recognition service request failed for "
            f"{url} with status {failed.status_code}: "
            f"{_get_error_detail(failed)}",
            response=failed,
        ) from exc

    try:
        return response.json()
    except ValueError as exc:
        raise ValueError(
            "Face recognition service returned invalid JSON for "
            f"{url} with status {response.status_code}: "
            f"{_get_response_preview(response)}"
        ) from exc


def face_model_name() -> str:
    """The face model the face service detects and encodes with (a site setting)."""
    return str(site_config.FACE_RECOGNITION_MODEL)


def get_face_encodings(
    image_path: str, known_face_locations: list[tuple[int, int, int, int]]
) -> list[npt.NDArray[float64] | None]:
    payload: dict[str, object] = {
        "source": image_path,
        "face_locations": known_face_locations,
        "model_name": face_model_name(),
    }
    face_encoding = _post_to_face_service("/face-encodings", payload)

    # One per location; None where the sidecar detected no face there.
    return [
        None if encoding is None else np.array(encoding)
        for encoding in face_encoding["encodings"]
    ]


def detect_faces(
    image_path: str,
) -> list[tuple[list[int], npt.NDArray[float64] | None, float | None]]:
    payload: dict[str, object] = {
        "source": image_path,
        "model_name": face_model_name(),
    }
    response = _post_to_face_service("/face-locations", payload)
    locations = response["face_locations"]
    encodings = _one_per_face(response.get("encodings"), len(locations))
    det_scores = _one_per_face(response.get("det_scores"), len(locations))
    return [
        (
            location,
            None if encoding is None else np.array(encoding),
            float(det_score) if isinstance(det_score, int | float) else None,
        )
        for location, encoding, det_score in zip(locations, encodings, det_scores)
    ]


def _one_per_face(values: object, faces: int) -> list[object]:
    if not isinstance(values, list) or len(values) != faces:
        return [None] * faces
    return values


def get_face_locations(image_path: str) -> list[list[int]]:
    return [location for location, _, _ in detect_faces(image_path)]
