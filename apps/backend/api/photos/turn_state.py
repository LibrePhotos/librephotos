from __future__ import annotations

from typing import TYPE_CHECKING, TypedDict

from api.models import PhotoEdit
from api.models.thumbnail import Thumbnail

if TYPE_CHECKING:
    from api.models import Photo


class TurnMovedOnError(Exception):
    pass


class CurrentTurn(TypedDict):
    turn_state: str
    thumbnail_revision: int
    picture_pending: bool


def turn_state(edit: PhotoEdit | None, render_version: int) -> str:
    if edit is not None and edit.shows_picture_edit:
        return f"edit-{edit.version}"
    return f"render-{render_version}"


def check_turn_state(expected: str | None, current: str) -> None:
    if expected is not None and expected != current:
        raise TurnMovedOnError(current)


def current_turn(photo: Photo) -> CurrentTurn:
    edit = PhotoEdit.objects.filter(pk=photo.pk).first()
    render_version, rendered_version, revision = (
        Thumbnail.objects.filter(pk=photo.pk)
        .values_list("render_version", "rendered_version", "revision")
        .first()
    ) or (0, 0, 0)
    return {
        "turn_state": turn_state(edit, render_version),
        "thumbnail_revision": revision,
        "picture_pending": render_version > rendered_version,
    }
