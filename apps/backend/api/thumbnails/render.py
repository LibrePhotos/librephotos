from __future__ import annotations

import contextlib
import logging
import os
import shutil
import time
import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import timedelta
from functools import partial
from typing import TYPE_CHECKING, Final, NamedTuple

import requests
from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from PIL import Image

from api.editing.faces import place_after_regeneration
from api.editing.thumbnail_source import (
    VideoInput,
    shows_edit,
    thumbnail_source,
    video_thumbnail_source,
)
from api.lazy_import import LazyModule
from api.mime import EXIF_ORIENTED_EXTENSIONS, extension
from api.models.photo import Photo
from api.models.thumbnail import (
    STAGED_THUMBNAIL_DIR,
    Thumbnail,
    staged_thumbnail_path,
    thumbnail_file_paths,
    thumbnail_path,
)
from api.photos.file_cleanup import remove_abandoned_staged_thumbnails
from api.photos.media_files import is_raw
from api.photos.right_drive import WrongDriveError, on_wrong_drive
from api.runtime import binaries, sidecars
from api.runtime.features import feature_enabled
from api.thumbnails import thumbhash
from api.thumbnails.unreadable import UnreadableImageError, undecodable
from api.video import color
from api.video.ffmpeg_budget import thumbnail_threads
from api.video.no_metadata import NO_METADATA

if TYPE_CHECKING:
    import numpy as np
else:
    np = LazyModule("numpy")

# Loaded on first render: the API server imports this module but never renders.
if TYPE_CHECKING:
    import pyvips
else:
    pyvips = LazyModule("pyvips")
if TYPE_CHECKING:
    from api.thumbnails import decoding
else:
    decoding = LazyModule("api.thumbnails.decoding")

logger = logging.getLogger(__name__)


_ORIENTATION_TRANSFORMS = {
    2: lambda image: image.flip(pyvips.enums.Direction.HORIZONTAL),
    3: lambda image: image.rot180(),
    4: lambda image: image.flip(pyvips.enums.Direction.VERTICAL),
    5: lambda image: image.rot90().flip(pyvips.enums.Direction.HORIZONTAL),
    6: lambda image: image.rot270(),
    7: lambda image: image.rot270().flip(pyvips.enums.Direction.HORIZONTAL),
    8: lambda image: image.rot90(),
}


def apply_local_orientation(
    image: pyvips.Image, local_orientation: int
) -> pyvips.Image:
    """Apply a user-specified orientation transform to an already-upright pyvips image.

    ``local_orientation`` is numbered 1-8 like EXIF Orientation, but 6 and 8
    are swapped: 6 turns counter-clockwise where EXIF 6 turns clockwise
    (#2595); 5 and 7 match EXIF. Orientation 1 is the identity (no change).
    The image passed in is assumed to be already auto-rotated by pyvips (i.e.
    it is visually upright), so this function applies *additional*
    rotation/flip on top.

    What each value does to a visually-upright image (libvips' ``rot90`` is
    a quarter turn clockwise):
        1 – no change
        2 – flip horizontal
        3 – rotate 180°
        4 – flip vertical
        5 – rotate 90° CW then flip horizontal
        6 – rotate 90° CCW
        7 – rotate 90° CCW then flip horizontal
        8 – rotate 90° CW
    """
    transform = _ORIENTATION_TRANSFORMS.get(local_orientation)
    if transform is None:
        return image
    return transform(image)


# WebP encoding is half of what a thumbnail costs. At Q95, effort 2 encodes in
# half the time of libwebp's default 4 and gives files of the same size, about
# 0.4 dB lower in PSNR at ~43 dB, which cannot be seen.
#
# ``keep`` drops every piece of the original's metadata except its colour
# profile. libvips copies EXIF and XMP into the output by default, so a
# thumbnail carried the photo's GPS position, camera serial number and
# keywords, and a public photo link (which only serves the big thumbnail)
# handed them out whatever the owner's share_location setting said. The ICC
# profile stays, or a wide-gamut photo would render with the wrong colours.
#
# The quality ``Q`` is a setting per size: see ``_big_webp`` and
# ``_square_webp``.
WEBP: dict[str, object] = {
    "effort": 2,
    "keep": "icc",
}  # pyvips.enums.ForeignKeep.ICC

# The big thumbnail of the releases before BIG_THUMBNAIL_HEIGHT and
# BIG_THUMBNAIL_QUALITY existed, and still their defaults. A legacy render
# (``render_big_thumbnail_to``) reproduces those releases.
LEGACY_BIG_HEIGHT = 1080
LEGACY_BIG_QUALITY = 95


def _big_webp() -> dict[str, object]:
    """WEBP for the big thumbnail, at BIG_THUMBNAIL_QUALITY (95 by default).

    The lightbox shows it, and pHash and the ML models read it.
    """
    return {**WEBP, "Q": settings.BIG_THUMBNAIL_QUALITY}


def _square_webp() -> dict[str, object]:
    """WEBP for the 500 and 250 px squares the grids show.

    They are the bulk of what a timeline downloads, and at Q95 they cost a
    third of the big thumbnail's bytes. At SQUARE_THUMBNAIL_QUALITY (80 by
    default, as in the Rust experiment) they shrink by 60-70 % and encode a
    third faster for an SSIM of ~0.95 against the source.
    """
    return {**WEBP, "Q": settings.SQUARE_THUMBNAIL_QUALITY}


def _webp_for(output_path: str) -> dict[str, object]:
    return _big_webp() if "thumbnails_big" in output_path else _square_webp()


def renders_exif_orientation(path: str) -> bool:
    """Whether rotating ``path`` through its EXIF Orientation rotates its thumbnail."""
    if is_raw(path):
        return False
    return extension(path) in EXIF_ORIENTED_EXTENSIONS


def _autorotated(image: pyvips.Image, exif_orientation: int) -> pyvips.Image:
    tagged = image.copy()
    tagged.set_type(pyvips.GValue.gint_type, "orientation", exif_orientation)
    return tagged.autorot()


def exif_orientation_showing(exif_orientation: int, local_orientation: int) -> int:
    """The EXIF Orientation that shows a file the way it renders today.

    A file tagged ``exif_orientation`` and rendered with ``local_orientation``
    on top looks exactly like the same file tagged with the returned value and
    rendered with no local orientation. Worked out by running both through
    libvips' own autorotation and ``apply_local_orientation`` on a small
    asymmetric image, because the two do not share a convention:
    ``apply_local_orientation`` renders 6 as a quarter turn counter-clockwise
    where EXIF 6 is clockwise (the frontend negates the angle it sends to
    match), so composing the numbers directly writes the opposite turn.
    """
    probe = pyvips.Image.new_from_array(np.arange(6, dtype=np.uint8).reshape(2, 3))
    target = apply_local_orientation(
        _autorotated(probe, exif_orientation), local_orientation
    ).numpy()
    for candidate in range(1, 9):
        shown = _autorotated(probe, candidate).numpy()
        if shown.shape == target.shape and (shown == target).all():
            return candidate
    raise ValueError(
        f"no EXIF orientation shows {exif_orientation} under {local_orientation}"
    )


def local_orientation_after(folded: int, current: int) -> int:
    probe = pyvips.Image.new_from_array(np.arange(6, dtype=np.uint8).reshape(2, 3))
    start = apply_local_orientation(probe, folded)
    target = apply_local_orientation(probe, current).numpy()
    for candidate in range(1, 9):
        shown = apply_local_orientation(start, candidate).numpy()
        if shown.shape == target.shape and (shown == target).all():
            return candidate
    raise ValueError(f"no local orientation turns {folded} into {current}")


_DETAIL_CHARS = 300


def _write_webp(image: pyvips.Image, path: str, **options: object) -> None:
    try:
        image.write_to_file(path, **options)
    except pyvips.Error as error:
        detail = " ".join(str(error.detail or "").split())[:_DETAIL_CHARS]
        raise pyvips.Error(f"{error.message}: {detail}", error.detail) from error


def _media_path(output_path: str, hash: str, file_type: str) -> str:
    return thumbnail_path(output_path, hash, file_type)


def _reorient_file_in_place(complete_path: str, local_orientation: int) -> None:
    if not local_orientation or local_orientation == 1:
        return
    x = pyvips.Image.new_from_file(complete_path)
    x = x.copy_memory()
    x = apply_local_orientation(x, local_orientation)
    _write_webp(x, complete_path, **_big_webp())


RAW_UNDECODABLE_STATUS = 422


def _undecodable_raw(error: requests.HTTPError) -> bool:
    return (
        error.response is not None
        and error.response.status_code == RAW_UNDECODABLE_STATUS
    )


def _request_raw_thumbnail(
    input_path: str,
    output_height: int,
    complete_path: str,
    local_orientation: int,
    quality: int | None = None,
) -> str:
    """Have the RAW service render a big thumbnail, at ``quality`` or else
    BIG_THUMBNAIL_QUALITY."""
    json = {
        "source": input_path,
        "destination": complete_path,
        "height": output_height,
        "quality": settings.BIG_THUMBNAIL_QUALITY if quality is None else quality,
    }
    from api.runtime.http_timeouts import THUMBNAIL

    # An error status raises here, before its body is read as a thumbnail.
    try:
        response = sidecars.post("thumbnail", "/", json=json, timeout=THUMBNAIL).json()
    except requests.HTTPError as error:
        if _undecodable_raw(error):
            raise UnreadableImageError(
                f"the RAW service cannot decode {input_path}: {error}"
            ) from error
        raise
    # The RAW service applies auto-orientation internally.  Apply
    # any user-specified rotation on top.
    _reorient_file_in_place(complete_path, local_orientation)
    return response["thumbnail"]


def _resize_big_thumbnail(
    output_height: int, complete_path: str, hash: str, file_type: str
) -> str:
    # only encode raw image in worse case, smaller thumbnails can get created from the big thumbnail instead
    big_thumbnail_path = _media_path("thumbnails_big", hash, file_type)
    x = pyvips.Image.thumbnail(
        big_thumbnail_path,
        10000,
        height=output_height,
        size=pyvips.enums.Size.DOWN,
    )
    # The big thumbnail already has EXIF auto-rotation and any
    # local_orientation applied, so we only resize here.
    _write_webp(x, complete_path, **_square_webp())
    return complete_path


def _oriented(image: pyvips.Image, local_orientation: int) -> pyvips.Image:
    if local_orientation and local_orientation != 1:
        return apply_local_orientation(image, local_orientation)
    return image


def _decode_thumbnail(
    input_path: str, output_height: int, local_orientation: int
) -> pyvips.Image:
    return _oriented(decoding.thumbnail(input_path, output_height), local_orientation)


def _render_thumbnail(
    input_path: str,
    output_height: int,
    complete_path: str,
    local_orientation: int,
    webp: dict[str, object],
) -> str:
    x = _decode_thumbnail(input_path, output_height, local_orientation)
    _write_webp(x, complete_path, **webp)
    return complete_path


def _render_raw_thumbnail(
    input_path: str, output_height: int, complete_path: str, local_orientation: int
) -> str:
    """A RAW's thumbnail from its embedded preview, or else the RAW service."""
    preview = decoding.raw_preview(input_path, output_height)
    if preview is None:
        return _request_raw_thumbnail(
            input_path, output_height, complete_path, local_orientation
        )
    _write_webp(_oriented(preview, local_orientation), complete_path, **_big_webp())
    return complete_path


def _render_big_thumbnail(
    input_path: str, complete_path: str, local_orientation: int
) -> pyvips.Image | None:
    """Write the big thumbnail; return it in memory when it was rendered here."""
    height = settings.BIG_THUMBNAIL_HEIGHT
    if is_raw(input_path):
        image = decoding.raw_preview(input_path, height)
        if image is None:
            _request_raw_thumbnail(input_path, height, complete_path, local_orientation)
            return None
        image = _oriented(image, local_orientation)
    else:
        image = _decode_thumbnail(input_path, height, local_orientation)
    _write_webp(image, complete_path, **_big_webp())
    return image


def _load_big_thumbnail(complete_path: str) -> pyvips.Image:
    # From bytes: on Windows a file libvips has opened stays open, and a
    # thumbnail that is regenerated later could not be deleted.
    with open(complete_path, "rb") as handle:
        return pyvips.Image.new_from_buffer(handle.read(), "")


def render_big_thumbnail_to(
    input_path: str,
    output_path: str,
    local_orientation: int = 1,
    legacy: bool = False,
    height: int | None = None,
) -> str:
    """Render the big thumbnail of ``input_path`` to an arbitrary file.

    Same image ``create_thumbnail`` would put in ``thumbnails_big``, RAW files
    through the same service, but written where the caller asks instead of
    under MEDIA_ROOT, for comparing a file against what is already indexed.
    It is BIG_THUMBNAIL_HEIGHT high unless the caller passes the ``height`` of
    the thumbnail it compares with.

    ``legacy`` renders it as releases before the embedded RAW previews and
    WebP effort 2 did: every RAW through the service, libwebp's default effort,
    1080 px at Q95. A photo indexed by one of them carries a perceptual hash of
    that render.
    """
    if legacy:
        return _render_legacy_big_thumbnail_to(
            input_path, output_path, local_orientation
        )
    if height is None:
        height = settings.BIG_THUMBNAIL_HEIGHT
    if is_raw(input_path):
        return _render_raw_thumbnail(input_path, height, output_path, local_orientation)
    return _render_thumbnail(
        input_path, height, output_path, local_orientation, _big_webp()
    )


def _render_legacy_big_thumbnail_to(
    input_path: str, output_path: str, local_orientation: int
) -> str:
    if is_raw(input_path):
        return _request_raw_thumbnail(
            input_path,
            LEGACY_BIG_HEIGHT,
            output_path,
            local_orientation,
            quality=LEGACY_BIG_QUALITY,
        )
    image = _decode_thumbnail(input_path, LEGACY_BIG_HEIGHT, local_orientation)
    _write_webp(image, output_path, Q=LEGACY_BIG_QUALITY, keep=WEBP["keep"])
    return output_path


def create_thumbnail(
    input_path: str,
    output_height: int,
    output_path: str,
    hash: str,
    local_orientation: int = 1,
) -> str:
    """Render one static (WebP) thumbnail of ``input_path`` into ``output_path``."""
    complete_path = _media_path(output_path, hash, ".webp")
    if not is_raw(input_path):
        return _render_thumbnail(
            input_path,
            output_height,
            complete_path,
            local_orientation,
            _webp_for(output_path),
        )
    if "thumbnails_big" in output_path:
        return _render_raw_thumbnail(
            input_path, output_height, complete_path, local_orientation
        )
    return _resize_big_thumbnail(output_height, complete_path, hash, ".webp")


# Output directory -> height of the square (WebP) thumbnails. They are resized
# from the big one, which is BIG_THUMBNAIL_HEIGHT high.
SQUARE_THUMBNAIL_HEIGHTS = {"square_thumbnails": 500}


def _write_static_thumbnails(
    input_path: str,
    targets: dict[str, str],
    big_source: str,
    local_orientation: int,
) -> None:
    big: pyvips.Image | None = None
    if "thumbnails_big" in targets:
        big = _render_big_thumbnail(
            input_path, targets["thumbnails_big"], local_orientation
        )
        big_source = targets["thumbnails_big"]
    smaller = [path for path in targets if path != "thumbnails_big"]
    if not smaller:
        return
    if big is None:
        big = _load_big_thumbnail(big_source)
    big = big.copy_memory()
    for output_path in smaller:
        small = big.thumbnail_image(
            10000,
            height=SQUARE_THUMBNAIL_HEIGHTS[output_path],
            size=pyvips.enums.Size.DOWN,
        )
        _write_webp(small, targets[output_path], **_square_webp())


# A five-second clip of a 4K HEVC video takes a slow ARM box well under a
# minute (VIDEO_PREVIEW_SECONDS allows up to 30); ffmpeg still running after
# this is stuck on the file.
FFMPEG_TIMEOUT = 300


class VideoThumbnailError(RuntimeError):
    """ffmpeg failed, or never finished, making a video thumbnail."""


class VideoThumbnailTimeoutError(VideoThumbnailError):
    pass


class UnreadableVideoError(VideoThumbnailError):
    pass


class VideoToolBlockedError(VideoThumbnailError):
    pass


class ThumbnailFileBusyError(PermissionError):
    pass


BLOCKED_BY_POLICY_WINERRORS: Final = frozenset({225, 226, 1260, 4551, 4580, 4581, 4582})
SHARING_VIOLATION: Final = 32
HELD_RETRY_SECONDS: Final = (0.05, 0.1, 0.2, 0.4, 0.8)
WARNED_MEDIA_FAILURES = (
    UnreadableVideoError,
    UnreadableImageError,
    ThumbnailFileBusyError,
    VideoToolBlockedError,
)


AVERROR_INVALIDDATA = -0x41444E49
INVALID_DATA_EXITS = frozenset(
    {AVERROR_INVALIDDATA & 0xFFFFFFFF, AVERROR_INVALIDDATA & 0xFF}
)


_blocked_tools_told: set[str] = set()


def log_media_failure(
    log: logging.Logger, error: Exception, message: str, *args: object
) -> None:
    if isinstance(error, VideoToolBlockedError):
        _tell_blocked_once(log, error)
        return
    if isinstance(error, WARNED_MEDIA_FAILURES):
        log.warning(message, *args)
        return
    log.exception(message, *args)


def _tell_blocked_once(log: logging.Logger, error: VideoToolBlockedError) -> None:
    if str(error) in _blocked_tools_told:
        log.info("no video thumbnail: %s", error)
        return
    _blocked_tools_told.add(str(error))
    log.warning(
        "Windows does not let ffmpeg run, so videos get no thumbnails: %s. "
        "Smart App Control, an Application Control policy or a virus scanner "
        "blocked it; allow ffmpeg there and scan again.",
        error,
    )


# What ffmpeg prints when it decoded no frame to write, whether it then exits
# 0 (an empty WebP, an mp4 with no frame) or fails (libwebp_anim flushed empty
# reports "Cannot allocate memory").
_NO_FRAME = "Output file is empty, nothing was encoded"
_NO_PACKETS = "streams received no packets"
_NO_DECODED_FRAME = "Cannot determine format of input"
_NO_VIDEO_STREAM = "Output file does not contain any stream"


def _run_ffmpeg(args: list[str], output: str) -> None:
    """Run ffmpeg to write *output*; raise VideoThumbnailError if it fails.

    A failed or killed run can leave a truncated file behind, which the next
    thumbnail pass would take for a finished one, so it is removed.

    A run that writes no frame tries once more ignoring the file's edit list:
    an iPhone clip's can start the video past every frame it holds, and
    ffmpeg then decodes none. The option exists only for MOV and MP4, so it
    fails on other files, which have no edit list to ignore.
    """
    if _wrote_a_frame(args, output):
        return
    if _wrote_a_frame(["-ignore_editlist", "1", *args], output, quiet=True):
        return
    _remove_partial(output)
    raise UnreadableVideoError("ffmpeg decoded no frame of the video")


def _wrote_a_frame(args: list[str], output: str, quiet: bool = False) -> bool:
    """Run ffmpeg once; whether it wrote a frame.

    Any other failure raises VideoThumbnailError, or with ``quiet`` counts
    as no frame.
    """
    try:
        stderr = binaries.run_tool("ffmpeg", args, timeout=FFMPEG_TIMEOUT).stderr
    except binaries.ToolError as e:
        if quiet or _decoded_no_frame(e):
            return False
        _remove_partial(output)
        raise _video_error(e) from e
    return _NO_FRAME.encode() not in stderr


def _video_error(error: binaries.ToolError) -> VideoThumbnailError:
    if _blocked_by_policy(error):
        return VideoToolBlockedError(str(error))
    if not isinstance(error, binaries.ToolFailedError):
        return VideoThumbnailError(str(error))
    if error.returncode is None:
        return VideoThumbnailTimeoutError(str(error))
    no_stream = _NO_VIDEO_STREAM in error.stderr_tail
    if error.returncode in INVALID_DATA_EXITS or no_stream:
        return UnreadableVideoError(str(error))
    return VideoThumbnailError(str(error))


def _blocked_by_policy(error: binaries.ToolError) -> bool:
    cause = error.__cause__
    return (
        isinstance(error, binaries.ToolMissingError)
        and getattr(cause, "winerror", None) in BLOCKED_BY_POLICY_WINERRORS
    )


def _decoded_no_frame(error: binaries.ToolError) -> bool:
    if not isinstance(error, binaries.ToolFailedError) or error.returncode is None:
        return False
    tail = error.stderr_tail
    return _NO_FRAME in tail or (_NO_PACKETS in tail and _NO_DECODED_FRAME in tail)


def _remove_partial(output: str) -> None:
    try:
        os.remove(output)
    except FileNotFoundError:
        pass


PREVIEW_MAX_FPS = 30
PREVIEW_FRAME_RATE = (
    f"fps='if(between(source_fps,1,{PREVIEW_MAX_FPS}),source_fps,{PREVIEW_MAX_FPS})'"
)


def create_animated_thumbnail(
    input_path: str,
    output_height: int,
    output_path: str,
    hash: str,
    transfer: str | None = None,
) -> None:
    """Write the first VIDEO_PREVIEW_SECONDS of a video, ``output_height`` high, as an mp4."""
    output = _media_path(output_path, hash, ".mp4")
    threads = thumbnail_threads()
    command = [
        "-y",
        *threads,
        "-i",
        input_path,
        "-to",
        str(settings.VIDEO_PREVIEW_SECONDS),
        "-vcodec",
        "libx264",
        *threads,
        "-crf",
        str(settings.VIDEO_PREVIEW_CRF),
        "-an",
        *NO_METADATA,
        *color.h264_video_args(
            input_path, f"{PREVIEW_FRAME_RATE},scale=-2:{output_height}", transfer
        ),
        output,
    ]
    _run_ffmpeg(command, output)


def create_thumbnail_for_video(
    input_path: str,
    output_path: str,
    hash: str,
    file_type: str,
    transfer: str | None = None,
) -> None:
    output = _media_path(output_path, hash, file_type)
    command = [
        "-y",
        *thumbnail_threads(),
        "-ss",
        "00:00:00.000",
        "-i",
        input_path,
        "-vframes",
        "1",
        *NO_METADATA,
    ]
    # No resizing here, so there is a filter only when the source is HDR and
    # the grabbed frame would otherwise be washed out.
    tonemap = color.video_filter(input_path, transfer=transfer)
    if tonemap:
        command += ["-filter:v", tonemap]
    command.append(output)

    _run_ffmpeg(command, output)


def does_static_thumbnail_exist(output_path: str, hash: str) -> bool:
    """Whether the WebP thumbnail is on disk, whole.

    libvips creates the file before it writes the picture, so a worker killed
    meanwhile leaves it empty or cut short; such a file is made again rather
    than read as a thumbnail.
    """
    return _whole_webp(_media_path(output_path, hash, ".webp"))


def _whole_webp(path: str) -> bool:
    """Whether ``path`` is as long as its RIFF header says, from 12 bytes."""
    try:
        with open(path, "rb") as handle:
            header = handle.read(12)
            size = os.fstat(handle.fileno()).st_size
    except OSError:
        return False
    if len(header) < 12 or header[:4] != b"RIFF" or header[8:] != b"WEBP":
        return False
    return int.from_bytes(header[4:8], "little") + 8 == size


def big_thumbnail_size(hash: str) -> tuple[int, int] | None:
    """Width and height of the big thumbnail on disk, or None if there is none.

    Only the header is read.
    """
    try:
        with Image.open(_media_path("thumbnails_big", hash, ".webp")) as image:
            return image.size
    except OSError:
        return None


def does_video_thumbnail_exist(output_path: str, hash: str) -> bool:
    return os.path.exists(_media_path(output_path, hash, ".mp4"))


# ---------------------------------------------------------------------------
# A photo's thumbnails: rendering them, rebuilding them, and what is read back
# from them (aspect ratio, placeholder colour, perceptual hash). Moved out of
# the ``Thumbnail`` model so the model does no I/O (#2336); every function
# takes the Thumbnail row as its first argument.

type Output = tuple[str, str]

BIG: Final[Output] = ("thumbnails_big", ".webp")
STILL: Final[Output] = ("square_thumbnails", ".webp")
CLIP: Final[Output] = ("square_thumbnails", ".mp4")


def _outputs(photo: Photo) -> tuple[Output, ...]:
    if photo.video and feature_enabled("VIDEO_PREVIEWS"):
        return BIG, STILL, CLIP
    return BIG, STILL


def _output_path(photo_hash: str, output: Output) -> str:
    directory, extension = output
    return _media_path(directory, photo_hash, extension)


def _output_name(photo_hash: str, output: Output) -> str:
    directory, extension = output
    return os.path.join(directory, photo_hash + extension)


def _on_disk(photo_hash: str, output: Output) -> bool:
    if output == CLIP:
        return does_video_thumbnail_exist(output[0], photo_hash)
    return does_static_thumbnail_exist(output[0], photo_hash)


def _missing_outputs(photo: Photo) -> tuple[Output, ...]:
    outputs = _outputs(photo)
    missing = tuple(o for o in outputs if not _on_disk(photo.image_hash, o))
    return missing if photo.video or not missing else outputs


def create_video_posters(thumbnail: Thumbnail) -> None:
    ticket = want_thumbnails(thumbnail, request=False)
    missing = () if _on_disk(thumbnail.photo.image_hash, STILL) else (STILL,)
    staged = stage_thumbnails(thumbnail, ticket, missing, still_required=True)
    publish_thumbnails(thumbnail, replace(staged, square=None), first_build=True)


def _render_still(thumbnail: Thumbnail, targets: Mapping[Output, str]) -> None:
    big = targets.get(BIG) or _output_path(thumbnail.photo.image_hash, BIG)
    _write_static_thumbnails(big, {STILL[0]: targets[STILL]}, big, 1)


def _try_still(thumbnail: Thumbnail, targets: Mapping[Output, str]) -> bool:
    try:
        _render_still(thumbnail, targets)
    except (pyvips.Error, OSError) as error:
        logger.warning(
            "could not make the poster of video %s: %s",
            thumbnail.photo.image_hash,
            error,
        )
        return False
    return True


def _original_of(thumbnail: Thumbnail) -> str:
    path = thumbnail.main_file_path()
    if on_wrong_drive(thumbnail.photo.owner_id, path):
        raise WrongDriveError("the drive with this photo is not connected")
    return path


def _try_clip(
    thumbnail: Thumbnail, footage: VideoInput, path: str, has_still: bool
) -> bool:
    photo = thumbnail.photo
    try:
        create_animated_thumbnail(
            input_path=footage.path,
            output_height=SQUARE_THUMBNAIL_HEIGHTS[CLIP[0]],
            output_path=STAGED_THUMBNAIL_DIR,
            hash=_staged_stem(path),
            transfer=footage.transfer,
        )
    except VideoThumbnailTimeoutError as error:
        if not has_still:
            raise
        logger.warning("video %s gets no animated preview: %s", photo.image_hash, error)
        return False
    return True


def _staged_stem(path: str) -> str:
    return os.path.splitext(os.path.basename(path))[0]


class Rendered(NamedTuple):
    made: list[Output]
    footage: VideoInput | None


def _render_video(
    thumbnail: Thumbnail, targets: Mapping[Output, str], still_required: bool
) -> Rendered:
    photo = thumbnail.photo
    footage = None
    if BIG in targets or CLIP in targets:
        footage = video_thumbnail_source(photo, _original_of(thumbnail))
    if BIG in targets and footage is not None:
        create_thumbnail_for_video(
            input_path=footage.path,
            output_path=STAGED_THUMBNAIL_DIR,
            hash=_staged_stem(targets[BIG]),
            file_type=BIG[1],
            transfer=footage.transfer,
        )
    made = list(targets)
    if STILL in targets:
        if still_required or CLIP not in _outputs(photo):
            _render_still(thumbnail, targets)
        elif not _try_still(thumbnail, targets):
            made.remove(STILL)
    has_still = STILL in made or (
        STILL not in targets and _on_disk(photo.image_hash, STILL)
    )
    if (
        CLIP in targets
        and footage is not None
        and not _try_clip(thumbnail, footage, targets[CLIP], has_still)
    ):
        made.remove(CLIP)
    return Rendered(made, footage)


def _render_outputs(
    thumbnail: Thumbnail, targets: Mapping[Output, str], still_required: bool
) -> Rendered:
    if not targets:
        return Rendered([], None)
    os.makedirs(os.path.dirname(next(iter(targets.values()))), exist_ok=True)
    if thumbnail.photo.video:
        return _render_video(thumbnail, targets, still_required)
    input_path, orientation = thumbnail_source(
        thumbnail.photo, thumbnail.main_file_path()
    )
    if input_path == thumbnail.main_file_path():
        input_path = _original_of(thumbnail)
    files = {directory: path for (directory, _), path in targets.items()}
    _write_static_thumbnails(input_path, files, targets[BIG], orientation)
    return Rendered(list(targets), None)


def _remove_clip_on_commit(photo_hash: str) -> None:
    transaction.on_commit(partial(_remove_partial, _output_path(photo_hash, CLIP)))


def _is_complete(thumbnail: Thumbnail) -> bool:
    photo = thumbnail.photo
    square = CLIP if CLIP in _outputs(photo) else STILL
    named = (
        thumbnail.thumbnail_big.name == _output_name(photo.image_hash, BIG)
        and thumbnail.square_thumbnail.name == _output_name(photo.image_hash, square)
        and thumbnail.video_poster == bool(photo.video)
    )
    if not named or _missing_outputs(photo):
        return False
    return square == CLIP or not _on_disk(photo.image_hash, CLIP)


def generate_thumbnail(thumbnail: Thumbnail) -> None:
    try:
        if thumbnail._state.adding:
            thumbnail.save()
        if _is_complete(thumbnail):
            return
        ticket = want_thumbnails(thumbnail, request=False)
        staged = stage_thumbnails(thumbnail, ticket, _missing_outputs(thumbnail.photo))
        publish_thumbnails(thumbnail, staged, first_build=True)
    except Exception as e:
        log_media_failure(
            logger,
            e,
            "could not generate thumbnail for image %s: %s",
            thumbnail.main_file_path(),
            e,
        )
        raise e


def regenerate_thumbnails(
    thumbnail: Thumbnail, new_colors: bool = False, rescale_faces: bool = True
) -> None:
    ticket = want_thumbnails(thumbnail)
    staged = stage_thumbnails(thumbnail, ticket)
    published = publish_thumbnails(thumbnail, staged, rescale_faces=rescale_faces)
    if published and new_colors:
        refresh_dominant_color(thumbnail)


REPAIR_DELAY = timedelta(minutes=2)
REPAIR_KEY_PREFIX = "thumbnail-repair"


class RenderTicket(NamedTuple):
    local_orientation: int
    version: int


@dataclass(frozen=True)
class StagedThumbnails:
    revision: int
    local_orientation: int
    files: tuple[tuple[str, str], ...]
    source: str
    square: Output | None
    whole: bool
    footage: VideoInput | None = None


def request_thumbnails(photo: Photo, thumbnail_id: uuid.UUID) -> int:
    from api.jobs.queue import enqueue_task_at

    rows = Thumbnail.objects.filter(pk=thumbnail_id)
    rows.update(render_version=F("render_version") + 1)
    version = rows.values_list("render_version", flat=True).get()
    enqueue_task_at(
        repair_thumbnails,
        photo.pk,
        version,
        at=timezone.now() + REPAIR_DELAY,
        dedupe_key=_repair_key(photo.pk, version),
    )
    return version


def _repair_key(photo_id: uuid.UUID, version: int) -> str:
    return f"{REPAIR_KEY_PREFIX}:{photo_id}:{version}"


def is_being_rendered(thumbnail: Thumbnail) -> bool:
    from api.jobs.queue import open_dedupe_keys

    if thumbnail.rendered_version >= thumbnail.render_version:
        return False
    key = _repair_key(thumbnail.pk, thumbnail.render_version)
    return key in open_dedupe_keys(key)


def want_thumbnails(thumbnail: Thumbnail, request: bool = True) -> RenderTicket:
    photo = thumbnail.photo
    with transaction.atomic():
        photo.refresh_from_db(
            fields=["image_hash", "main_file", "video", "local_orientation"],
            from_queryset=Photo.objects.select_for_update(),
        )
        if request:
            version = request_thumbnails(photo, thumbnail.pk)
        else:
            version = (
                Thumbnail.objects.filter(pk=thumbnail.pk)
                .values_list("render_version", flat=True)
                .get()
            )
    return RenderTicket(photo.local_orientation or 1, version)


def repair_thumbnails(photo_id: uuid.UUID, version: int) -> None:
    thumbnail = (
        Thumbnail.objects.select_related("photo", "photo__main_file")
        .filter(pk=photo_id)
        .first()
    )
    if (
        thumbnail is None
        or thumbnail.rendered_version >= version
        or thumbnail.photo.main_file is None
    ):
        return
    ticket = want_thumbnails(thumbnail, request=False)
    thumbnail.refresh_from_db(fields=["rendered_version"])
    if thumbnail.rendered_version >= ticket.version:
        return
    if thumbnail.photo.video:
        color.record(thumbnail.photo)
    try:
        staged = stage_thumbnails(thumbnail, ticket)
    except WARNED_MEDIA_FAILURES as error:
        logger.warning("could not repair the thumbnails of %s: %s", photo_id, error)
        return
    publish_thumbnails(thumbnail, staged)


def rotate_thumbnails(
    thumbnail: Thumbnail, local_orientation: int, revision: int
) -> bool:
    staged = stage_thumbnails(thumbnail, RenderTicket(local_orientation, revision))
    return publish_thumbnails(thumbnail, staged)


def stage_thumbnails(
    thumbnail: Thumbnail,
    ticket: RenderTicket,
    missing: Sequence[Output] | None = None,
    still_required: bool = False,
) -> StagedThumbnails:
    photo = thumbnail.photo
    photo.local_orientation = ticket.local_orientation
    outputs = _outputs(photo)
    token = uuid.uuid4().hex
    targets = {
        output: staged_thumbnail_path(photo.image_hash, token, *output)
        for output in (outputs if missing is None else missing)
    }
    if targets:
        remove_abandoned_staged_thumbnails()
    try:
        made, footage = _render_outputs(thumbnail, targets, still_required)
    except Exception:
        _discard_paths(targets.values())
        raise
    animated = CLIP in outputs and (CLIP in made or CLIP not in targets)
    return StagedThumbnails(
        ticket.version,
        ticket.local_orientation,
        tuple(
            (targets[output], _output_path(photo.image_hash, output)) for output in made
        ),
        source=photo.main_file_id or "",
        square=CLIP if animated else STILL,
        whole=len(targets) == len(outputs),
        footage=footage,
    )


def _discard_paths(paths: Iterable[str]) -> None:
    for path in paths:
        with contextlib.suppress(OSError):
            os.remove(path)


def discard_staged(staged: StagedThumbnails) -> None:
    _discard_paths(path for path, _ in staged.files)


def publish_thumbnails(
    thumbnail: Thumbnail,
    staged: StagedThumbnails,
    rescale_faces: bool = True,
    first_build: bool = False,
) -> bool:
    photo = thumbnail.photo
    photo_hash = photo.image_hash
    _wait_until_free(staged)
    with transaction.atomic():
        Photo.objects.select_for_update().filter(pk=photo.pk).first()
        versions = (
            Thumbnail.objects.select_for_update()
            .filter(pk=thumbnail.pk)
            .values_list("render_version", "rendered_version")
            .first()
        )
        if versions is None or versions[0] != staged.revision:
            discard_staged(staged)
            return False
        has_big = _has_big(staged, photo_hash)
        size_before = big_thumbnail_size(photo_hash)
        _replace_all(staged)
        _record_published(
            thumbnail,
            staged,
            first_build,
            new_picture=not first_build or (has_big and versions[1] < versions[0]),
        )
        if rescale_faces and has_big:
            place_after_regeneration(photo, size_before, big_thumbnail_size(photo_hash))
        if first_build:
            return True
        photo.local_orientation = staged.local_orientation
        refresh_thumbhash(thumbnail)
        calculate_aspect_ratio(thumbnail)
        refresh_perceptual_hash(thumbnail)
    return True


def _has_big(staged: StagedThumbnails, photo_hash: str) -> bool:
    return _output_path(photo_hash, BIG) in {final for _, final in staged.files}


PUBLISHED_FIELDS: Final = (
    "thumbnail_big",
    "square_thumbnail",
    "video_poster",
    "render_version",
    "rendered_version",
    "rendered_from",
    "cut_version",
    "revision",
    "aspect_ratio",
    "dominant_color",
    "thumbhash",
)


def _record_published(
    thumbnail: Thumbnail,
    staged: StagedThumbnails,
    first_build: bool,
    new_picture: bool,
) -> None:
    photo = thumbnail.photo
    if not first_build:
        _remove_other_files(staged, photo.image_hash)
    elif photo.video and staged.square == STILL:
        _remove_clip_on_commit(photo.image_hash)
    fields: dict[str, object] = {
        "video_poster": photo.video and _on_disk(photo.image_hash, STILL)
    }
    if staged.square is not None:
        fields["thumbnail_big"] = _output_name(photo.image_hash, BIG)
        fields["square_thumbnail"] = _output_name(photo.image_hash, staged.square)
    if staged.whole:
        fields["rendered_version"] = staged.revision
        if not shows_edit(photo):
            fields["rendered_from"] = staged.source
    if new_picture:
        fields["revision"] = F("revision") + 1
    if staged.footage is not None:
        fields["cut_version"] = _cut_shown(thumbnail, staged)
    Thumbnail.objects.filter(pk=thumbnail.pk).update(**fields)
    thumbnail.refresh_from_db(fields=PUBLISHED_FIELDS)


def _cut_shown(thumbnail: Thumbnail, staged: StagedThumbnails) -> int | None:
    cut = staged.footage.cut if staged.footage is not None else None
    if staged.whole:
        return cut
    shown = (
        Thumbnail.objects.filter(pk=thumbnail.pk)
        .values_list("cut_version", flat=True)
        .get()
    )
    return cut if shown == cut else None


def _remove_other_files(staged: StagedThumbnails, photo_hash: str) -> None:
    finals = {final for _, final in staged.files}
    _discard_paths(p for p in thumbnail_file_paths(photo_hash) if p not in finals)


def _replace_all(staged: StagedThumbnails) -> None:
    replaced: list[tuple[str, str | None]] = []
    try:
        for path, final in staged.files:
            os.makedirs(os.path.dirname(final), exist_ok=True)
            backup = _backup(final, path)
            try:
                _replace(path, final)
            except OSError:
                if backup is not None:
                    with contextlib.suppress(OSError):
                        os.remove(backup)
                raise
            replaced.append((final, backup))
    except OSError:
        for final, backup in reversed(replaced):
            _restore(final, backup)
        discard_staged(staged)
        raise
    for _, backup in replaced:
        if backup is not None:
            with contextlib.suppress(OSError):
                os.remove(backup)


def _wait_until_free(staged: StagedThumbnails) -> None:
    try:
        for path, final in staged.files:
            _wait_while_held(path)
            _wait_while_held(final)
    except ThumbnailFileBusyError:
        discard_staged(staged)
        raise


def _wait_while_held(path: str) -> None:
    for delay in (*HELD_RETRY_SECONDS, None):
        try:
            os.replace(path, path)
            return
        except PermissionError as error:
            if not _held(error):
                return
            if delay is None:
                raise _busy(error, path) from error
            time.sleep(delay)
        except OSError:
            return


def _replace(source: str, target: str) -> None:
    try:
        os.replace(source, target)
    except PermissionError as error:
        if _held(error):
            raise _busy(error, target) from error
        raise


def _held(error: PermissionError) -> bool:
    return getattr(error, "winerror", None) == SHARING_VIOLATION


def _busy(error: PermissionError, path: str) -> ThumbnailFileBusyError:
    return ThumbnailFileBusyError(
        error.errno, "another program kept the file open", path
    )


def _backup(final: str, staged_path: str) -> str | None:
    if not os.path.exists(final):
        return None
    backup = f"{staged_path}.previous"
    try:
        os.link(final, backup)
    except OSError:
        shutil.copy2(final, backup)
    return backup


def _restore(final: str, backup: str | None) -> None:
    try:
        if backup is None:
            os.remove(final)
        else:
            os.replace(backup, final)
    except OSError:
        logger.error("could not put back thumbnail %s after a failed publish", final)


def refresh_dominant_color(thumbnail: Thumbnail) -> None:
    """Sample the placeholder colour again from the thumbnails just built.

    ``calculate_dominant_color`` keeps a colour once set, so a washed-out HDR
    video rebuilt tonemapped would keep the desaturated one. A colour that
    cannot be sampled again is cleared: the neutral placeholder, not the
    old rendering's.
    """
    thumbnail.dominant_color = None
    calculate_dominant_color(thumbnail)
    if thumbnail.dominant_color is None:
        thumbnail.save(update_fields=["dominant_color"])
        _resend_photo(thumbnail)


def _placeholder_source(thumbnail: Thumbnail) -> str:
    """The picture the placeholders are sampled from.

    A video's square thumbnails are mp4 clips, which PIL cannot open; its big
    thumbnail is a still. Raises ValueError when the field names no file.
    """
    source = (
        thumbnail.thumbnail_big if thumbnail.photo.video else thumbnail.square_thumbnail
    )
    return source.path


def thumbhash_of(thumbnail: Thumbnail) -> str | None:
    """The ThumbHash of the photo's thumbnail; None when it cannot be read."""
    try:
        return thumbhash.thumbhash_of_file(_placeholder_source(thumbnail))
    except OSError, ValueError:
        # No file name, no file, not a picture or a truncated one.
        logger.info("Cannot calculate the ThumbHash of %s", thumbnail)
        return None


def calculate_thumbhash(thumbnail: Thumbnail) -> None:
    """Store the photo's ThumbHash, the grid's placeholder; kept once set."""
    if thumbnail.thumbhash:
        return
    refresh_thumbhash(thumbnail)


def refresh_thumbhash(thumbnail: Thumbnail) -> None:
    """Sample the ThumbHash again from the thumbnails just built.

    One that cannot be sampled is cleared: the dominant colour shows instead.
    """
    previous = thumbnail.thumbhash
    thumbnail.thumbhash = thumbhash_of(thumbnail)
    thumbnail.save(update_fields=["thumbhash"])
    if thumbnail.thumbhash != previous:
        _resend_photo(thumbnail)


def refresh_perceptual_hash(thumbnail: Thumbnail) -> None:
    """Re-read the photo's perceptual hash from the thumbnail just built.

    The scan compares this against the file on disk to tell a rewritten
    file from a replaced one, so a stale value left behind by a rotation
    would cost the photo its faces on the next scan.

    An edited photo keeps the hash of its original: the scan compares the
    file, not the edit, and an edit is not a new picture.
    """
    from api.duplicates.perceptual_hash import calculate_hash_from_thumbnail

    if shows_edit(thumbnail.photo):
        return

    big = thumbnail.thumbnail_big
    if not big or not os.path.exists(big.path):
        return
    phash = calculate_hash_from_thumbnail(big.path)
    if not phash:
        return
    thumbnail.photo.perceptual_hash = phash
    thumbnail.photo.save(update_fields=["perceptual_hash"])


def calculate_aspect_ratio(thumbnail: Thumbnail) -> None:
    """Store the big thumbnail's width / height as ``aspect_ratio``."""
    try:
        # Relies on big thumbnail for correct aspect ratio. The thumbnail is
        # a file we generated ourselves, so read its dimensions directly
        # instead of asking the exif service: a photo without an aspect
        # ratio is filtered out of every grid view, and that must not hinge
        # on a sidecar being reachable.
        if not thumbnail.thumbnail_big:
            logger.warning(
                "no big thumbnail for photo %s; skipping aspect ratio",
                thumbnail.photo_id,
            )
            return
        with Image.open(thumbnail.thumbnail_big.path) as img:
            width, height = img.size
        if not height or not width:
            logger.warning(
                "missing dimensions for image %s; skipping aspect ratio",
                thumbnail.thumbnail_big.path,
            )
            return
        ratio = round(width / height, 2)
        changed = ratio != thumbnail.aspect_ratio
        thumbnail.aspect_ratio = ratio
        thumbnail.save(update_fields=["aspect_ratio"])
        if changed:
            _resend_photo(thumbnail)
    except FileNotFoundError:
        logger.warning(
            "the big thumbnail of photo %s is not on disk; no aspect ratio",
            thumbnail.photo_id,
        )
    except Exception as error:
        if not undecodable(error):
            logger.exception(
                "could not calculate aspect ratio for image %s",
                thumbnail.thumbnail_big.path,
            )
            return
        logger.warning(
            "the big thumbnail of photo %s cannot be read; no aspect ratio: %s",
            thumbnail.photo_id,
            error,
        )


def calculate_dominant_color(thumbnail: Thumbnail, palette_size: int = 16) -> None:
    """Store the thumbnail's most common colour as ``dominant_color``.

    Kept once set: a colour already stored is not sampled again.
    """
    if thumbnail.dominant_color:
        return
    try:
        dominant_color = _most_common_color(
            _placeholder_source(thumbnail), palette_size
        )
    except OSError, ValueError:
        # No file name (ValueError from .path), no file, not a picture or a
        # truncated one (OSError, PIL's UnidentifiedImageError included).
        dominant_color = None
    if dominant_color is None:
        logger.info("Cannot calculate dominant color %s object", thumbnail)
        return
    # Stored as the text of the RGB list, e.g. "[12, 34, 56]"; the
    # serializers read it back that way.
    thumbnail.dominant_color = str(dominant_color)
    thumbnail.save(update_fields=["dominant_color"])
    _resend_photo(thumbnail)


def _resend_photo(thumbnail: Thumbnail) -> None:
    """Bump the photo: the delta feed sends its aspect ratio and colour."""
    Photo.objects.filter(pk=thumbnail.photo_id).update(last_modified=timezone.now())


def _most_common_color(path: str, palette_size: int) -> list[int] | None:
    """The RGB of the colour that covers most of the picture at ``path``."""
    with Image.open(path) as img:
        # Resize image to speed up processing
        img.thumbnail((100, 100))

        # Reduce colors (uses k-means internally)
        paletted = img.convert("P", palette=Image.Palette.ADAPTIVE, colors=palette_size)

    # A "P" image has a palette and, with at most palette_size colours, its
    # colour list, counted by palette index.
    palette = paletted.getpalette()
    colors = paletted.getcolors()
    if palette is None or not colors:
        return None
    _, palette_index = max(colors)
    if not isinstance(palette_index, int):
        return None
    return palette[palette_index * 3 : palette_index * 3 + 3]
