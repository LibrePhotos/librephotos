"""What a file on disk is: its ``File`` type, its content hash, whether the
scan can load it, and the ``File`` row for it.

Moved out of ``api.models.file`` so the model does no I/O (#2336): hashing
reads the whole file, the type comes from a content sniff, and
``is_valid_media`` loads libvips, Pillow and LibRaw. The extension sets these
answer from live in ``api.mime``.
"""

from __future__ import annotations

import hashlib
import logging
import os

from api.mime import (
    AUDIO_EXTENSIONS,
    IMAGE_EXTENSIONS,
    METADATA_EXTENSIONS,
    RAW_EXTENSIONS,
    VIDEO_EXTENSIONS,
    extension,
    sniffed_mime_type,
)
from api.models.file import File, FileCopy
from api.models.user import User
from api.photos.paths import is_staged_for_deletion
from api.runtime.features import feature_enabled

logger = logging.getLogger(__name__)

# Most optimal value for performance/memory. Found here:
# https://stackoverflow.com/questions/17731660/hashlib-optimal-size-of-chunks-to-be-used-in-md5-update
BUFFER_SIZE = 65536


class StagedForDeletionError(ValueError):
    pass


def get_or_create_file(path: str, user: User, hash_value: str | None = None) -> File:
    """The File row for ``path``: the existing one, or a new one.

    An existing row is returned as it is, without hashing the file: if its
    content has changed, the rescan re-keys it (``File.rekey``). A row flagged
    missing whose file is back on disk (a network share or removable drive
    that was unmounted during a scan) is not missing anymore. A path whose
    bytes already have a row at another path is an exact copy: it gets that
    row, and a ``FileCopy`` so the next scan knows the path.

    Args:
        path: The file system path to the file
        user: The user who owns this file (used for hash calculation)
        hash_value: ``calculate_hash(user, path)`` when the caller already
            has it; hashing reads the whole file, so it is done only once.
    """
    if is_staged_for_deletion(path):
        raise StagedForDeletionError("a file staged for deletion is never indexed")
    existing = File.objects.filter(path=path).first()
    if existing:
        if existing.missing and os.path.exists(path):
            existing.missing = False
            existing.save(update_fields=["missing"])
        return existing
    hash_value = hash_value or calculate_hash(user, path)
    file = File.objects.filter(hash=hash_value).first() or File.create(
        path, hash_value, detect_file_type(path)
    )
    if file.path != path:
        return _as_copy(file, path)
    # The path holds its own content now; it is nobody's copy anymore.
    FileCopy.objects.filter(path=path).delete()
    return file


def _as_copy(file: File, path: str) -> File:
    """``path`` holds the same bytes as ``file``: record it as a copy (#2417).

    File rows are keyed by content hash, so the copy shares ``file``'s row.
    When the row's own path is gone, the copy takes the row over instead, so
    the photo keeps a file on disk.
    """
    if file.missing or not os.path.exists(file.path):
        logger.info("a copy takes over the missing file %s", file.hash)
        file.take_over_copy(path)
        return file
    FileCopy.objects.update_or_create(path=path, defaults={"file": file})
    return file


def detect_file_type(path: str) -> int:
    file_type = File.IMAGE
    if is_raw(path):
        file_type = File.RAW_FILE
    if is_video(path):
        file_type = File.VIDEO
    if is_metadata(path):
        file_type = File.METADATA_FILE
    return file_type


def is_video(path: str) -> bool:
    if extension(path) in AUDIO_EXTENSIONS:
        return False
    try:
        # Sniffed only: a corrupt file with a video extension must not become a video.
        return (sniffed_mime_type(path) or "").find("video") != -1
    except OSError, TypeError, ValueError:
        # A file that cannot be read, or a path the sniffer refuses.
        logger.error("Error while checking if file is video: %s", path)
        return False


def is_raw(path: str) -> bool:
    return extension(path) in RAW_EXTENSIONS


def is_metadata(path: str) -> bool:
    return extension(path) in METADATA_EXTENSIONS


def looks_like_media(path: str) -> bool:
    """Whether ``path`` is meant to be a photo or video, loadable or not.

    True when the extension is a known image, video, RAW or XMP one, or when
    the content sniff says ``image/*`` or ``video/*``. A scan reports a file
    that looks like media but does not load (a corrupt JPEG) as a failure, and
    ignores everything else (``.pp3``, ``.aae``, ``.json``, ``Thumbs.db``).
    """
    if extension(path) in IMAGE_EXTENSIONS | VIDEO_EXTENSIONS:
        return True
    if is_raw(path) or is_metadata(path):
        return True
    if extension(path) in AUDIO_EXTENSIONS:
        return False
    return (sniffed_mime_type(path) or "").startswith(("image/", "video/"))


def is_valid_media(path: str, user: User | None, name: str | None = None) -> bool:
    """Whether the scan or an upload takes the file at ``path``.

    Args:
        path: The file on disk.
        user: Its owner.
        name: The client's file name, for an upload staged at a path of its
            own (``<upload_id>.part``) whose extension says nothing. The
            name's extension is the client's claim, so it is checked against
            the content: a RAW name is taken when LibRaw opens the file, and
            a sidecar name not at all (an upload is a photo or a video).
    """
    if is_staged_for_deletion(path) or is_staged_for_deletion(name or ""):
        return False
    if extension(name or path) in AUDIO_EXTENSIONS or _is_empty(path):
        return False
    if is_video(path=path):
        # Once per file of a scan: feature_enabled caches the site switches.
        video_on = feature_enabled("VIDEO")
        if not video_on:
            logger.info("Video support is disabled, skipping %s", path)
        return video_on
    if name is not None:
        return (is_raw(name) and _libraw_opens(path)) or _can_decode(path)
    if is_metadata(path=path) or is_raw(path=path):
        return True
    return _can_decode(path)


def _is_empty(path: str) -> bool:
    try:
        return os.path.getsize(path) == 0
    except OSError:
        return False


def _libraw_opens(path: str) -> bool:
    """Whether LibRaw recognises ``path`` as a camera RAW."""
    try:
        # Imported here for the same reason as in _can_decode.
        from api.thumbnails import decoding

        return decoding.libraw_opens(path)
    except ImportError as e:
        logger.info("Could not handle %s, because %s", path, str(e))
        return False


def _can_decode(path: str) -> bool:
    """Whether an image loader recognises ``path``; why not, at INFO."""
    try:
        # Imported here: it loads libvips, Pillow's HEIC/JXL plugins and
        # LibRaw, which the API server never needs.
        from api.thumbnails import decoding

        decodable = decoding.can_decode(path)
    except (ImportError, OSError) as e:
        # A loader library that is missing or fails to load (pyvips raises
        # OSError without libvips), or a file it cannot read.
        logger.info("Could not handle %s, because %s", path, str(e))
        return False
    if not decodable:
        logger.info("Could not handle %s: no loader recognises it", path)
    return decodable


def calculate_hash(user: User, path: str) -> str:
    try:
        hash_md5 = hashlib.md5()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(BUFFER_SIZE), b""):
                hash_md5.update(chunk)
        return hash_md5.hexdigest() + str(user.id)
    except Exception as e:
        logger.error("Could not calculate hash for file %s", path)
        raise e
