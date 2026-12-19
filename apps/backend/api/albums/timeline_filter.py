"""The timeline filter: which media a date-album listing shows (issue #2130).

One place turns a user plus request params into ``Q`` filters, so the day list
(``/api/albums/date/list/``), a day's pages (``/api/albums/date/<id>/``) and
server-side select-all (``build_photo_queryset``) agree on exactly which photos
are in view. If they did not, a day's placeholder count would not match its
pages, and "select all, then delete" could reach photos the timeline hid.

The saved filter has four keys, the same as ``User.default_timeline_filter``:

* ``media``: ``all``, ``photos`` (no videos) or ``videos``,
* ``hide_screenshots`` / ``hide_documents``: leave that media category out,
* ``favorites``: only photos rated at least ``User.favorite_min_rating``.

The user's saved default applies only when the request asks for it with
``apply_default``, so older clients and every other view keep their behaviour,
and never on a public view (``public`` or ``username``): the viewer's default
must not filter someone else's public timeline.
Explicit params then override the default key by key:

* ``media`` (``all``/``photos``/``videos``), or the older ``video`` / ``photo``,
* ``hide_screenshots`` / ``hide_documents``,
* ``favorite``: ``true`` shows only favorites, ``false`` turns a saved
  favorites-only default off,
* ``is_screenshot`` / ``is_document``: ``true`` shows only that category (the
  Screenshots page), ``false`` hides it.

``archived`` (#545) is a request param only, never part of the saved default:
the timeline sends ``false`` (archived photos leave it), the Archive page
``true``, and every other view leaves it out and shows archived photos with
the rest.

Every flag is tri-state: a true word, a false word, or absent. These params
used to be read by truthiness, so ``?is_screenshot=false`` returned *only*
screenshots.
"""

from __future__ import annotations

from collections.abc import Collection, Mapping
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING

from django.conf import settings
from django.db.models import Q

from api.models.labels_shown import LABEL_KEYS, shows_photo_labels
from api.models.photo_labels import ColorLabel, Pick

if TYPE_CHECKING:
    from django.contrib.auth.models import AnonymousUser

    from api.models import User

MEDIA_CHOICES = ("all", "photos", "videos")
NOT_REJECTED = "not_rejected"
PICK_FILTERS: dict[str, tuple[str, ...]] = {
    Pick.PICKED: (Pick.PICKED,),
    Pick.REJECTED: (Pick.REJECTED,),
    NOT_REJECTED: (Pick.NONE, Pick.PICKED),
}

#: The keys a saved ``User.default_timeline_filter`` may hold, and their type.
DEFAULT_FILTER_KEYS = {
    "media": str,
    "hide_screenshots": bool,
    "hide_documents": bool,
    "favorites": bool,
    "color_label": str,
    "pick": str,
}

_FALSE_WORDS = {"false", "0", "no", "off"}


def parse_tristate(value: object) -> bool | None:
    """``True``, ``False`` or ``None`` (absent) for a query-string or JSON flag.

    Only a false word (``false``, ``0``, ``no``, ``off``) is false. Any other
    non-empty value is true, the way any non-empty value switched these
    filters on before.
    """
    if isinstance(value, bool):
        return value
    if isinstance(value, int):
        return value != 0
    word = "" if value is None else str(value).strip().lower()
    if not word:
        return None
    return word not in _FALSE_WORDS


@dataclass(frozen=True)
class TimelineFilter:
    """A resolved filter. ``media`` is one of ``MEDIA_CHOICES`` or ``none``
    (``?video=true&photo=true`` asks for both and gets neither).
    ``screenshots`` / ``documents`` are ``any``, ``hide`` or ``only``; ``only``
    is never saved as a default, it is what the Screenshots page asks for."""

    media: str = "all"
    screenshots: str = "any"
    documents: str = "any"
    favorites: bool = False
    #: ``True``: only archived photos (the Archive page); ``False``: none of
    #: them (the timeline); ``None``: archived or not.
    archived: bool | None = None
    color_label: str | None = None
    pick: str | None = None

    @property
    def keeps_unlabelled(self) -> bool:
        color_kept = self.color_label in (None, ColorLabel.NONE)
        return color_kept and (
            self.pick is None or Pick.NONE in PICK_FILTERS[self.pick]
        )

    def without_labels(self) -> TimelineFilter:
        return replace(self, color_label=None, pick=None)

    def q(self, user: User | AnonymousUser, prefix: str = "") -> list[Q]:
        """Positive ``Q`` objects for this filter on ``<prefix>`` photo fields.

        Pass them to the same ``.filter()`` call as the rest of the photo
        conditions. With ``prefix="photos__"`` (a multi-valued join from an
        album) an ``exclude()`` or ``~Q`` would drop every album that holds a
        single screenshot; ``Q(photos__is_screenshot=False)`` keeps the album
        and its other photos.
        """
        filters: list[Q] = []
        if self.media in ("photos", "none"):
            filters.append(Q(**{f"{prefix}video": False}))
        if self.media in ("videos", "none"):
            filters.append(Q(**{f"{prefix}video": True}))
        for field, mode in (
            ("is_screenshot", self.screenshots),
            ("is_document", self.documents),
        ):
            if mode == "hide":
                filters.append(Q(**{f"{prefix}{field}": False}))
            elif mode == "only":
                filters.append(Q(**{f"{prefix}{field}": True}))
        if self.favorites:
            min_rating = getattr(
                user, "favorite_min_rating", settings.DEFAULT_FAVORITE_MIN_RATING
            )
            filters.append(Q(**{f"{prefix}rating__gte": min_rating}))
        if self.archived is not None:
            filters.append(Q(**{f"{prefix}archived": self.archived}))
        if self.color_label is not None:
            filters.append(Q(**{f"{prefix}color_label": self.color_label}))
        if self.pick is not None:
            filters.append(Q(**{f"{prefix}pick__in": PICK_FILTERS[self.pick]}))
        return filters


def saved_default(user: User | AnonymousUser) -> TimelineFilter:
    """The user's saved default as a ``TimelineFilter``; invalid keys ignored.

    The serializer validates what is saved, but a value written past it (the
    admin, a shell) must never break the timeline.
    """
    saved = getattr(user, "default_timeline_filter", None)
    if not getattr(user, "is_authenticated", False) or not isinstance(saved, dict):
        return TimelineFilter()
    if any(key in saved for key in LABEL_KEYS) and not shows_photo_labels(user):
        saved = {key: value for key, value in saved.items() if key not in LABEL_KEYS}
    media = saved.get("media")
    return TimelineFilter(
        media=media if media in MEDIA_CHOICES else "all",
        screenshots="hide" if saved.get("hide_screenshots") is True else "any",
        documents="hide" if saved.get("hide_documents") is True else "any",
        favorites=saved.get("favorites") is True,
        color_label=_choice(saved.get("color_label"), ColorLabel.values),
        pick=_choice(saved.get("pick"), PICK_FILTERS),
    )


def _media_override(params: Mapping[str, object]) -> str | None:
    media = params.get("media")
    if isinstance(media, str) and media in MEDIA_CHOICES:
        return media
    # The older params narrow the media types allowed; both together leave
    # none, as two filters on the same photo always did on the timeline.
    allowed = {"photos", "videos"}
    video = parse_tristate(params.get("video"))
    photo = parse_tristate(params.get("photo"))
    if video is not None:
        allowed.discard("photos" if video else "videos")
    if photo is not None:
        allowed.discard("videos" if photo else "photos")
    if len(allowed) == 2:
        return None
    return allowed.pop() if allowed else "none"


def _category_override(
    params: Mapping[str, object], only_param: str, hide_param: str
) -> str | None:
    only = parse_tristate(params.get(only_param))
    if only is not None:
        return "only" if only else "hide"
    hide = parse_tristate(params.get(hide_param))
    if hide is not None:
        return "hide" if hide else "any"
    return None


def _choice(value: object, choices: Collection[str]) -> str | None:
    return value if isinstance(value, str) and value in choices else None


def resolve_timeline_filter(
    user: User | AnonymousUser, params: Mapping[str, object]
) -> TimelineFilter:
    """The filter for ``params`` (query params or a select-all ``query``)."""
    # The date-album views pass their validated query (``public`` a bool);
    # a select-all ``query`` is read the way ``build_photo_queryset`` reads
    # it. Either way the default is never applied to a public view.
    public_view = bool(params.get("public")) or bool(params.get("username"))
    base = (
        saved_default(user)
        if parse_tristate(params.get("apply_default")) and not public_view
        else TimelineFilter()
    )
    media = _media_override(params)
    screenshots = _category_override(params, "is_screenshot", "hide_screenshots")
    documents = _category_override(params, "is_document", "hide_documents")
    favorites = parse_tristate(params.get("favorite"))
    color_label = _choice(params.get("color_label"), ColorLabel.values)
    pick = _choice(params.get("pick"), PICK_FILTERS)
    return TimelineFilter(
        media=base.media if media is None else media,
        screenshots=base.screenshots if screenshots is None else screenshots,
        documents=base.documents if documents is None else documents,
        favorites=base.favorites if favorites is None else favorites,
        archived=parse_tristate(params.get("archived")),
        color_label=base.color_label if color_label is None else color_label,
        pick=base.pick if pick is None else pick,
    )


def timeline_filter_q(
    user: User | AnonymousUser, params: Mapping[str, object], prefix: str = ""
) -> list[Q]:
    """Shorthand: the ``Q`` filters for ``params``; see ``TimelineFilter.q``."""
    return resolve_timeline_filter(user, params).q(user, prefix=prefix)


def validate_default_timeline_filter(value: object) -> dict[str, object]:
    """Return ``value`` if it is a valid saved default; raise ``ValueError``.

    Every key is optional, unknown keys and values are refused, and flags must
    be JSON booleans (not ``"true"`` or ``1``).
    """
    if not isinstance(value, dict):
        raise ValueError("must be an object")
    unknown = set(value) - set(DEFAULT_FILTER_KEYS)
    if unknown:
        raise ValueError(f"unknown keys: {', '.join(sorted(unknown))}")
    for key, expected in DEFAULT_FILTER_KEYS.items():
        if key in value and type(value[key]) is not expected:
            raise ValueError(f"{key} must be a {expected.__name__}")
    for key, choices in (
        ("media", MEDIA_CHOICES),
        ("color_label", ColorLabel.values),
        ("pick", tuple(PICK_FILTERS)),
    ):
        if key in value and value[key] not in choices:
            raise ValueError(f"{key} must be one of {', '.join(choices)}")
    return value
