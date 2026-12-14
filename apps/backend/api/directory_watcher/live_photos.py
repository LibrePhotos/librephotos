"""Which videos are the moving half of the photo beside them.

A Live Photo is a still and a clip of the same name in one folder. Cameras
and people also give a photo and an ordinary video the same name, so the name
alone does not make a pair: the clip is short, and where both files carry
Apple's content identifier, it is the same one.
"""

from __future__ import annotations

import logging
import os
from collections import Counter
from collections.abc import Collection, Sequence
from typing import NamedTuple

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


def moves_with(video_path: str, still_path: str) -> bool | None:
    """Whether the video is the still's moving half; None while a file cannot be read."""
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


def _rank(path: str) -> tuple[bool, str]:
    return extension(path) not in IMAGE_EXTENSIONS, path


class SplitGroup(NamedTuple):
    groups: list[list[str]]
    judged: list[str]


def split_group(paths: Sequence[str]) -> SplitGroup:
    """Files of one name, as the one or two photos they make.

    A still comes with its moving half; videos that only share its name make a
    photo of their own. ``judged`` are the videos whose files could be read.
    """
    stills = [p for p in paths if extension(p) in IMAGE_EXTENSIONS | RAW_EXTENSIONS]
    videos = [p for p in paths if extension(p) in VIDEO_EXTENSIONS]
    if not stills or not videos:
        return SplitGroup([list(paths)], [])
    still = min(stills, key=lambda p: (extension(p) not in IMAGE_EXTENSIONS, p))
    verdicts = {video: moves_with(video, still) for video in videos}
    own = [video for video, moves in verdicts.items() if not moves]
    judged = [video for video, moves in verdicts.items() if moves is not None]
    if not own:
        return SplitGroup([list(paths)], judged)
    named = {os.path.basename(video).lower() for video in own}
    apart = {p for p in paths if p in own or _file_described_by(p) in named}
    groups = [[p for p in paths if p not in apart], [p for p in paths if p in apart]]
    return SplitGroup(groups, judged)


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
    """Take ``file`` out of photos of the other kind that only share its name.

    Whether one of them is hidden: what it held must not show up either.
    """
    holders = Photo.objects.owned_by(user).filter(
        files=file, main_file__type__in=OTHER_KIND.get(file.type, ())
    )
    hidden = False
    for photo in holders.select_related("main_file"):
        if photo.main_file and are_siblings(photo.main_file.path, file.path):
            photo.files.remove(file)
            photo.save(update_fields=["last_modified"])
            hidden = hidden or photo.hidden
    return hidden


def mark_checked(user: User, videos: Collection[str]) -> None:
    """Spare the repair job a second look at these videos.

    Not one in two photos: the photo it moves with, and one of its own that
    the repair still has to join to it.
    """
    if not videos:
        return
    held = Photo.files.through.objects.filter(
        photo__owner=user, file__path__in=videos
    ).values_list("file_id", flat=True)
    once = [file_id for file_id, count in Counter(held).items() if count == 1]
    File.objects.filter(pk__in=once).update(motion_checked=True)
