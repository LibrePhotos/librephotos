from __future__ import annotations

from collections.abc import Mapping

from django.db import models

UNSET = "none"


class ColorLabel(models.TextChoices):
    NONE = UNSET, "None"
    RED = "red", "Red"
    YELLOW = "yellow", "Yellow"
    GREEN = "green", "Green"
    BLUE = "blue", "Blue"
    PURPLE = "purple", "Purple"


class Pick(models.TextChoices):
    NONE = UNSET, "None"
    PICKED = "picked", "Picked"
    REJECTED = "rejected", "Rejected"


DIGIKAM_COLOR_LABELS: dict[str, int] = {
    ColorLabel.NONE: 0,
    ColorLabel.RED: 1,
    ColorLabel.YELLOW: 3,
    ColorLabel.GREEN: 4,
    ColorLabel.BLUE: 5,
    ColorLabel.PURPLE: 6,
}
DIGIKAM_PICK_LABELS: dict[str, int] = {
    Pick.NONE: 0,
    Pick.REJECTED: 1,
    Pick.PICKED: 3,
}
DIGIKAM_PENDING = 2
REJECTED_RATING = -1

_COLOR_BY_NAME = {
    **{label.label.lower(): label.value for label in ColorLabel if label != UNSET},
    "magenta": ColorLabel.PURPLE.value,
}
_COLOR_BY_DIGIKAM = {number: label for label, number in DIGIKAM_COLOR_LABELS.items()}
_PICK_BY_DIGIKAM = {
    **{number: pick for pick, number in DIGIKAM_PICK_LABELS.items()},
    DIGIKAM_PENDING: Pick.NONE,
}


def lightroom_name(label: str) -> str:
    return ColorLabel(label).label


def _number(value: object) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, str):
        try:
            return int(value.strip())
        except ValueError:
            return None
    return None


def color_label_of(values: Mapping[str, object]) -> str | None:
    name = values.get("xmp_label")
    if isinstance(name, str) and name.strip().lower() in _COLOR_BY_NAME:
        return _COLOR_BY_NAME[name.strip().lower()]
    number = _number(values.get("digikam_color_label"))
    return None if number is None else _COLOR_BY_DIGIKAM.get(number)


def pick_of(values: Mapping[str, object]) -> str | None:
    number = _number(values.get("digikam_pick_label"))
    if number is not None and number in _PICK_BY_DIGIKAM:
        return _PICK_BY_DIGIKAM[number]
    if _number(values.get("rating")) == REJECTED_RATING:
        return Pick.REJECTED
    return None


def file_labels_of(values: Mapping[str, object]) -> dict[str, str | None]:
    return {"color_label": color_label_of(values), "pick": pick_of(values)}
