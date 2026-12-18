from __future__ import annotations

import logging
import math
import os
import time
import uuid
from collections.abc import Callable
from functools import partial
from typing import Final, NamedTuple

from django.db import IntegrityError, transaction
from django.db.models import BooleanField, Case, F, QuerySet, Value, When
from django.utils import timezone

from api.editing import files
from api.editing.renditions import (
    STORE_TRIES,
    EditMovedOnError,
    FileMissingError,
    lost_row_insert,
    trim_key,
)
from api.editing.thumbnail_source import served_cut, served_video
from api.jobs.queue import enqueue_task_at
from api.mime import MP4_EXTENSION, STREAM_COPY_MUXERS, extension
from api.models import Photo, PhotoEdit
from api.photos.file_removal import lock_shown_edits
from api.photos.right_drive import on_wrong_drive
from api.runtime import binaries
from api.sharing.copies import delete_copies
from api.thumbnails import render as thumbnails
from api.video import color, ffmpeg_budget, transcode_cache
from api.video.ffprobe import finite_number, probe_json
from api.video.transcode_cache import VideoSource, cut_key

logger = logging.getLogger(__name__)

MIN_LENGTH: Final = 0.1
EDGE: Final = 0.05
KEYFRAME_WINDOWS: Final = (10.0, 60.0)
SEEK_PAST_KEYFRAME: Final = 0.0005
COPY_TIMEOUT: Final = 600
EXACT_TIMEOUT_FLOOR: Final = 600
EXACT_SECONDS_PER_SECOND: Final = 20
EXACT_EXTENSION: Final = MP4_EXTENSION
EXACT_CRF: Final = "18"
EXACT_PRESET: Final = "fast"
EXACT_AUDIO_BITRATE: Final = "192k"
EVEN_SIZE: Final = "scale='trunc(iw/2)*2':'trunc(ih/2)*2'"
COPY_MUXERS: Final[dict[str, tuple[str, str]]] = {
    extension: (muxer, MP4_EXTENSION if muxer == "mp4" else extension)
    for extension, muxer in STREAM_COPY_MUXERS.items()
}
FASTSTART_MUXERS: Final = frozenset({"mp4", "mov"})
QUARTER_TURNS: Final = frozenset({90, 270})


class NotAVideoError(Exception):
    pass


class InvalidTrimError(Exception):
    pass


class NoCutError(Exception):
    pass


class CutError(Exception):
    pass


class _StaleError(Exception):
    pass


class Probed(NamedTuple):
    start_time: float
    duration: float
    width: int | None
    height: int | None


class Trim(NamedTuple):
    start: float
    end: float
    exact: bool


def video_file(photo: Photo) -> str:
    if not photo.video:
        raise NotAVideoError(photo.image_hash)
    main_file = photo.main_file
    if (
        main_file is None
        or not os.path.isfile(main_file.path)
        or on_wrong_drive(photo.owner_id, main_file.path)
    ):
        raise FileMissingError(photo.image_hash)
    return main_file.path


def _first(items: object) -> dict[str, object]:
    if isinstance(items, list) and items and isinstance(items[0], dict):
        return items[0]
    return {}


def _rotation(stream: dict[str, object]) -> int:
    found = stream.get("side_data_list")
    for side_data in found if isinstance(found, list) else []:
        if isinstance(side_data, dict) and "rotation" in side_data:
            turn = finite_number(side_data["rotation"])
            return int(turn) % 360 if turn is not None else 0
    return 0


def probe(path: str) -> Probed | None:
    answer = probe_json(
        [
            "-select_streams",
            "v:0",
            "-show_entries",
            "format=start_time,duration:stream=width,height:stream_side_data=rotation",
            path,
        ]
    )
    if answer is None:
        return None
    found = answer.get("format")
    container = found if isinstance(found, dict) else {}
    duration = finite_number(container.get("duration"))
    if duration is None or duration <= 0:
        return None
    stream = _first(answer.get("streams"))
    width, height = (
        finite_number(stream.get("width")),
        finite_number(stream.get("height")),
    )
    if width is None or height is None:
        return Probed(
            finite_number(container.get("start_time")) or 0.0, duration, None, None
        )
    if _rotation(stream) in QUARTER_TURNS:
        width, height = height, width
    return Probed(
        finite_number(container.get("start_time")) or 0.0,
        duration,
        int(width),
        int(height),
    )


def _keyframes(path: str, start_time: float, since: float, until: float) -> list[float]:
    answer = probe_json(
        [
            "-select_streams",
            "v:0",
            "-read_intervals",
            f"{start_time + since:.6f}%{start_time + until:.6f}",
            "-show_entries",
            "packet=pts_time,flags",
            path,
        ]
    )
    packets = answer.get("packets") if answer is not None else None
    times: list[float] = []
    for packet in packets if isinstance(packets, list) else []:
        if not isinstance(packet, dict) or "K" not in str(packet.get("flags", "")):
            continue
        seconds = finite_number(packet.get("pts_time"))
        if seconds is not None:
            times.append(seconds - start_time)
    return times


def keyframe_at_or_before(path: str, start_time: float, seconds: float) -> float | None:
    until = seconds + SEEK_PAST_KEYFRAME
    for window in (*KEYFRAME_WINDOWS, None):
        since = 0.0 if window is None else max(0.0, seconds - window)
        before = [
            at for at in _keyframes(path, start_time, since, until) if at <= until
        ]
        if before:
            return max(0.0, *before)
        if since == 0.0:
            return None
    return None


def can_copy(path: str) -> bool:
    return extension(path) in COPY_MUXERS


def duration_of(photo: Photo) -> float | None:
    stored = finite_number(photo.video_length) if photo.video_length else None
    if stored is not None and stored > 0:
        return stored
    main_file = photo.main_file
    if main_file is None or not os.path.isfile(main_file.path):
        return None
    probed = probe(main_file.path)
    return probed.duration if probed is not None else None


def _whole(start: float, end: float, duration: float) -> bool:
    return start <= EDGE and end >= duration - EDGE


def checked_trim(start: float, end: float, duration: float) -> tuple[float, float]:
    if not (math.isfinite(start) and math.isfinite(end)):
        raise InvalidTrimError("not finite")
    if start < 0 or end > duration + EDGE or end - start < MIN_LENGTH:
        raise InvalidTrimError("outside the video")
    end = min(end, duration)
    if _whole(start, end, duration):
        raise InvalidTrimError("the whole video")
    if end - start < MIN_LENGTH:
        raise InvalidTrimError("too short")
    return start, end


def planned_trim(
    photo: Photo, start: float, end: float, exact: bool
) -> tuple[Trim, Probed]:
    path = video_file(photo)
    probed = probe(path)
    if probed is None:
        raise InvalidTrimError("unreadable")
    start, end = checked_trim(start, end, probed.duration)
    if exact or not can_copy(path):
        return Trim(start, end, True), probed
    keyframe = keyframe_at_or_before(path, probed.start_time, start)
    if keyframe is None or _whole(keyframe, end, probed.duration):
        return Trim(start, end, True), probed
    return Trim(keyframe, end, False), probed


def _touch(photo: Photo) -> None:
    Photo.objects.filter(pk=photo.pk).update(last_modified=timezone.now())


def _queue_cut(photo_id: uuid.UUID, version: int) -> None:
    enqueue_task_at(
        cut_trim,
        photo_id,
        version,
        at=timezone.now(),
        dedupe_key=trim_key(photo_id, version),
    )


def _forget_others(image_hash: str) -> None:
    delete_copies(image_hash)


def _store(
    photo: Photo,
    change: Callable[[PhotoEdit], None],
    base_version: int | None,
    create: bool,
) -> PhotoEdit | None:
    with transaction.atomic():
        edit = PhotoEdit.objects.select_for_update().filter(pk=photo.pk).first()
        Photo.objects.select_for_update().filter(pk=photo.pk).first()
        current = edit.version if edit is not None else 0
        if base_version is not None and current != base_version:
            return None
        if edit is None:
            if not create:
                return None
            edit = PhotoEdit(photo=photo)
        change(edit)
        edit.version += 1
        edit.save()
        _touch(photo)
        if edit.trimmed:
            _queue_cut(photo.pk, edit.version)
            transaction.on_commit(
                partial(_forget_others, photo.image_hash), robust=True
            )
        else:
            transaction.on_commit(
                partial(_after_revert, photo, edit.version), robust=True
            )
    return edit


def _apply(trim: Trim, probed: Probed) -> Callable[[PhotoEdit], None]:
    def change(edit: PhotoEdit) -> None:
        edit.trim_start, edit.trim_end, edit.trim_exact = trim
        edit.rendition = PhotoEdit.Rendition.PENDING
        if probed.width is not None and probed.height is not None:
            edit.width, edit.height = probed.width, probed.height

    return change


def _save_on(
    photo: Photo, start: float, end: float, exact: bool, base_version: int | None
) -> PhotoEdit | None:
    trim, probed = planned_trim(photo, start, end, exact)
    return _store(photo, _apply(trim, probed), base_version, create=True)


def save_trim(
    photo: Photo, start: float, end: float, exact: bool, base_version: int | None
) -> PhotoEdit:
    try:
        edit = _save_on(photo, start, end, exact, base_version)
    except IntegrityError as error:
        if base_version != 0 or not lost_row_insert(error):
            raise
        raise EditMovedOnError(photo.image_hash) from error
    if edit is None:
        raise EditMovedOnError(photo.image_hash)
    return edit


def _untrim(edit: PhotoEdit) -> None:
    edit.trim_start = edit.trim_end = None
    edit.trim_exact = False
    edit.rendition = PhotoEdit.Rendition.NONE
    edit.width = edit.height = None


def reset_trim(photo: Photo) -> None:
    edit = PhotoEdit.objects.filter(pk=photo.pk).first()
    if edit is None or not edit.trimmed:
        return
    _store(photo, _untrim, None, create=False)


def _regenerate(photo: Photo) -> None:
    thumbnail = getattr(photo, "thumbnail", None)
    if thumbnail is None:
        return
    try:
        thumbnails.regenerate_thumbnails(thumbnail)
    except Exception:
        logger.exception(
            "photo %s: could not make its thumbnails again", photo.image_hash
        )


def _after_revert(photo: Photo, version: int) -> None:
    image_hash = photo.image_hash
    with transaction.atomic():
        shown = lock_shown_edits(image_hash)
        edit = PhotoEdit.objects.filter(pk=photo.pk).first()
        if edit is not None and edit.version == version:
            if not shown.exclude(pk=edit.pk).exists():
                files.remove_cuts(image_hash)
    delete_copies(image_hash)
    transcode_cache.discard_cuts(image_hash, below=version + 1)
    _regenerate(photo)


def cut_again(photo: Photo) -> bool:
    edit = PhotoEdit.objects.filter(pk=photo.pk).first()
    if edit is None or not edit.trimmed:
        return False
    color.record(photo)
    for _ in range(STORE_TRIES):
        edit = PhotoEdit.objects.filter(pk=photo.pk).first()
        if edit is None or edit.trim_start is None or edit.trim_end is None:
            return False
        try:
            stored = _save_on(
                photo, edit.trim_start, edit.trim_end, edit.trim_exact, edit.version
            )
        except InvalidTrimError, FileMissingError, NotAVideoError:
            logger.warning(
                "photo %s: its trim does not fit the new file, reverted",
                photo.image_hash,
            )
            stored = _store(photo, _untrim, edit.version, create=False)
        if stored is not None:
            return True
    return True


def _pending(photo_id: uuid.UUID, version: int) -> QuerySet[PhotoEdit]:
    return PhotoEdit.objects.filter(
        pk=photo_id, version=version, rendition=PhotoEdit.Rendition.PENDING
    )


def _part_of(final: str) -> str:
    return f"{final}.{uuid.uuid4().hex}.part"


def copy_command(source: str, part: str, trim: Trim, muxer: str) -> list[str]:
    command = [
        "-nostdin",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        f"{trim.start + SEEK_PAST_KEYFRAME:.6f}",
        "-i",
        source,
        "-t",
        f"{trim.end - trim.start:.6f}",
        "-map",
        "0:v:0",
        "-map",
        "0:a?",
        "-dn",
        "-sn",
        "-c",
        "copy",
        "-avoid_negative_ts",
        "make_zero",
    ]
    if muxer in FASTSTART_MUXERS:
        command += ["-movflags", "+faststart"]
    return [*command, "-f", muxer, part]


def exact_command(
    source: str, part: str, trim: Trim, transfer: str | None
) -> list[str]:
    threads = str(ffmpeg_budget.cpu_share(2))
    return [
        "-nostdin",
        "-loglevel",
        "error",
        "-y",
        "-threads",
        threads,
        "-filter_threads",
        threads,
        "-ss",
        f"{trim.start:.6f}",
        "-i",
        source,
        "-t",
        f"{trim.end - trim.start:.6f}",
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-dn",
        "-sn",
        "-threads",
        threads,
        "-c:v",
        "libx264",
        "-preset",
        EXACT_PRESET,
        "-crf",
        EXACT_CRF,
        *color.h264_video_args(source, EVEN_SIZE, transfer),
        "-c:a",
        "aac",
        "-b:a",
        EXACT_AUDIO_BITRATE,
        "-movflags",
        "+faststart",
        "-f",
        "mp4",
        part,
    ]


class Made(NamedTuple):
    part: str
    extension: str
    exact: bool


def _run(command: list[str], part: str, timeout: float) -> bool:
    try:
        binaries.run_tool("ffmpeg", command, timeout=timeout)
    except binaries.ToolError:
        files.remove(part)
        return False
    if os.path.isfile(part) and os.path.getsize(part) > 0:
        return True
    files.remove(part)
    return False


def make_cut(photo: Photo, trim: Trim, version: int) -> Made:
    source = video_file(photo)
    image_hash = photo.image_hash
    muxer = COPY_MUXERS.get(extension(source))
    if not trim.exact and muxer is not None:
        name, suffix = muxer
        part = _part_of(files.cut_path(image_hash, version, suffix))
        if _run(copy_command(source, part, trim, name), part, COPY_TIMEOUT):
            return Made(part, suffix, False)
        logger.info("photo %s: its streams cannot be copied, cut exactly", image_hash)
    part = _part_of(files.cut_path(image_hash, version, EXACT_EXTENSION))
    timeout = max(
        EXACT_TIMEOUT_FLOOR, EXACT_SECONDS_PER_SECOND * (trim.end - trim.start)
    )
    command = exact_command(source, part, trim, photo.video_color_transfer)
    if _run(command, part, timeout):
        return Made(part, EXACT_EXTENSION, True)
    raise CutError(image_hash)


def _fail(photo_id: uuid.UUID, version: int) -> None:
    _pending(photo_id, version).update(
        rendition=PhotoEdit.Rendition.FAILED, updated_at=timezone.now()
    )


def cut_trim(photo_id: uuid.UUID, version: int) -> None:
    edit = (
        _pending(photo_id, version)
        .select_related("photo", "photo__main_file", "photo__thumbnail")
        .first()
    )
    if edit is None or edit.trim_start is None or edit.trim_end is None:
        return
    photo = edit.photo
    image_hash = photo.image_hash
    started = time.monotonic()
    trim = Trim(edit.trim_start, edit.trim_end, edit.trim_exact)
    try:
        os.makedirs(
            os.path.dirname(files.cut_path(image_hash, version, "")), exist_ok=True
        )
        made = make_cut(photo, trim, version)
    except (CutError, FileMissingError, NotAVideoError, OSError) as error:
        logger.error(
            "photo %s: cutting trim version %s failed: %s",
            image_hash,
            version,
            type(error).__name__,
        )
        _fail(photo_id, version)
        return
    _publish(photo, version, made)
    logger.info(
        "photo %s: trim version %s cut in %.2f s",
        image_hash,
        version,
        time.monotonic() - started,
    )


def _publish(photo: Photo, version: int, made: Made) -> None:
    final = files.cut_path(photo.image_hash, version, made.extension)
    probed = probe(made.part)
    fields: dict[str, object] = {
        "rendition": PhotoEdit.Rendition.READY,
        "trim_exact": made.exact,
        "updated_at": timezone.now(),
    }
    if probed is not None and probed.width is not None:
        fields["width"], fields["height"] = probed.width, probed.height
    try:
        with transaction.atomic():
            if not _pending(photo.pk, version).update(**fields):
                raise _StaleError(photo.image_hash)
            files.move_into_place(made.part, final)
            _touch(photo)
            transaction.on_commit(partial(_after_cut, photo, version), robust=True)
    except _StaleError:
        files.remove(made.part)
    except OSError:
        logger.error("photo %s: cannot put its cut in place", photo.image_hash)
        files.remove(made.part)
        _fail(photo.pk, version)


def _after_cut(photo: Photo, version: int) -> None:
    image_hash = photo.image_hash
    files.remove_cuts(image_hash, below=version)
    delete_copies(image_hash)
    transcode_cache.discard_cuts(image_hash, below=version)
    _regenerate(photo)


def original_source(photo: Photo) -> VideoSource:
    main_file = photo.main_file
    return VideoSource(
        main_file.path if main_file is not None else "",
        photo.image_hash,
        photo.video_color_transfer,
        None,
    )


def video_source(photo: Photo, owner: bool, untrimmed: bool) -> VideoSource:
    original = original_source(photo)
    if owner and untrimmed:
        return original
    edit = PhotoEdit.objects.filter(pk=photo.pk).first()
    if edit is None or not edit.trimmed:
        return original
    found = served_video(photo, edit, owner)
    if found is not None and found.cut is not None:
        key = cut_key(photo.image_hash, found.cut)
        return VideoSource(found.path, key, found.transfer, found.cut)
    if owner:
        return original
    raise NoCutError(photo.image_hash)


def hides_footage(photo: Photo, thumbnails: bool) -> bool:
    if not photo.video:
        return False
    edit = PhotoEdit.objects.filter(pk=photo.pk).first()
    if edit is None or not edit.trimmed:
        return False
    found = served_cut(photo.image_hash, edit, owner=False)
    if found is None:
        return True
    thumbnail = getattr(photo, "thumbnail", None)
    return thumbnails and (thumbnail is None or thumbnail.cut_version != found[0])


def placeholder_withheld() -> Case:
    return Case(
        When(
            edit__rendition=PhotoEdit.Rendition.READY,
            thumbnail__cut_version=F("edit__version"),
            then=Value(False),
        ),
        When(
            video=True,
            edit__trim_start__isnull=False,
            edit__trim_end__isnull=False,
            then=Value(True),
        ),
        default=Value(False),
        output_field=BooleanField(),
    )


def trimmed_length(edit: PhotoEdit | None) -> float | None:
    if edit is None or edit.trim_start is None or edit.trim_end is None:
        return None
    return edit.trim_end - edit.trim_start
