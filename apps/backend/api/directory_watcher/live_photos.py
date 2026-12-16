from __future__ import annotations

import logging
import os
from collections import defaultdict
from collections.abc import Callable, Mapping, Sequence
from itertools import batched
from typing import NamedTuple

from django.db import transaction

from api.directory_watcher.file_grouping import get_file_grouping_key
from api.metadata.reader import MetadataReadError, get_metadata
from api.metadata.tags import Tags
from api.mime import (
    IMAGE_EXTENSIONS,
    LIVE_PHOTO_VIDEO_EXTENSIONS,
    RAW_EXTENSIONS,
    VIDEO_EXTENSIONS,
    XMP_EXTENSION,
    extension,
)
from api.models import File, Photo, User

logger = logging.getLogger(__name__)

LIVE_PHOTO_SECONDS = 5.0
SETTLE_BATCH = 100


def moves_with(video_path: str, still_path: str) -> bool | None:
    if extension(video_path) not in LIVE_PHOTO_VIDEO_EXTENSIONS:
        return False
    try:
        duration, video_id = get_metadata(
            video_path,
            [Tags.QUICKTIME_DURATION, Tags.LIVE_PHOTO_VIDEO_ID],
            try_sidecar=False,
        )
        seconds = _seconds(duration)
        if seconds is None or seconds > LIVE_PHOTO_SECONDS:
            return False
        if not video_id:
            return True
        [still_id] = get_metadata(
            still_path, [Tags.LIVE_PHOTO_IMAGE_ID], try_sidecar=False
        )
    except MetadataReadError as error:
        logger.warning("could not tell whether a video moves with its photo: %s", error)
        return None
    return not still_id or still_id == video_id


def _seconds(duration: object) -> float | None:
    if isinstance(duration, bool) or not isinstance(duration, int | float | str):
        return None
    try:
        return float(duration)
    except ValueError:
        return None


def are_siblings(path: str, other: str) -> bool:
    return get_file_grouping_key(path) == get_file_grouping_key(other)


class SplitGroup(NamedTuple):
    groups: list[list[str]]
    verdicts: dict[str, bool | None]


def split_group(
    paths: Sequence[str], joined: Callable[[str], bool] = lambda video: False
) -> SplitGroup:
    stills = [p for p in paths if extension(p) in IMAGE_EXTENSIONS | RAW_EXTENSIONS]
    videos = [p for p in paths if extension(p) in VIDEO_EXTENSIONS]
    if not stills or not videos:
        return SplitGroup([list(paths)], {})
    still = min(stills, key=lambda p: (extension(p) not in IMAGE_EXTENSIONS, p))
    verdicts: dict[str, bool | None] = {}
    own: set[str] = set()
    for video in videos:
        moves = verdicts[video] = moves_with(video, still)
        if not (joined(video) if moves is None else moves):
            own.add(video)
    if not own:
        return SplitGroup([list(paths)], verdicts)
    named = {os.path.basename(video).lower() for video in own}
    apart = {p for p in paths if p in own or _file_described_by(p) in named}
    groups = [[p for p in paths if p not in apart], [p for p in paths if p in apart]]
    return SplitGroup(groups, verdicts)


def is_joined(user: User, video: str) -> bool:
    return (
        Photo.objects.owned_by(user)
        .filter(files__path=video)
        .exclude(main_file__type=File.VIDEO)
        .exists()
    )


def _file_described_by(path: str) -> str | None:
    if extension(path) != XMP_EXTENSION:
        return None
    return get_file_grouping_key(path)[1]


OTHER_KIND = {
    File.VIDEO: (File.IMAGE, File.RAW_FILE),
    File.IMAGE: (File.VIDEO,),
    File.RAW_FILE: (File.VIDEO,),
}


def release_from_sibling(user: User, file: File) -> bool:
    holders = (
        Photo.objects.owned_by(user)
        .filter(files=file, main_file__type__in=OTHER_KIND.get(file.type, ()))
        .exclude(main_file__embedded_media=file)
    )
    hidden = False
    for photo in holders:
        photo.files.remove(file)
        photo.save(update_fields=["last_modified"])
        hidden = hidden or photo.hidden
    return hidden


def settle(verdicts: Mapping[str, bool | None]) -> None:
    for some in batched(verdicts, SETTLE_BATCH):
        with transaction.atomic():
            files = File.objects.filter(path__in=some)
            list(files.select_for_update().order_by("pk").values_list("pk"))
            settled = _settled({path: verdicts[path] for path in some})
            files.filter(path__in=settled).update(motion_checked=True)
            files.exclude(path__in=settled).update(motion_checked=False)


def _settled(verdicts: Mapping[str, bool | None]) -> list[str]:
    joined: defaultdict[tuple[str, int], list[bool]] = defaultdict(list)
    rows = Photo.files.through.objects.filter(file__path__in=verdicts).values_list(
        "file__path", "photo__owner_id", "photo__main_file__type"
    )
    for path, owner, kind in rows:
        joined[path, owner].append(kind != File.VIDEO)
    held = {path for path, _ in joined}
    open_still = {
        path for (path, _), found in joined.items() if found != [verdicts[path]]
    }
    return sorted(held - open_still)
