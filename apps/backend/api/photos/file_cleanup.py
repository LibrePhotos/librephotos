from __future__ import annotations

import logging
import os
import time

from api.models.thumbnail import (
    STAGED_THUMBNAIL_DIR,
    thumbnail_file_paths,
    thumbnail_path,
)
from api.sharing.copies import delete_copies

logger = logging.getLogger(__name__)


def delete_thumbnail_files(photo_hash: str) -> None:
    """Remove every thumbnail file named after ``photo_hash``, and the copies
    without metadata made for library shares (#2731)."""
    delete_copies(photo_hash)
    for path in thumbnail_file_paths(photo_hash):
        if os.path.exists(path):
            try:
                os.remove(path)
            except OSError:
                logger.error("could not remove thumbnail %s", path)
    remove_staged_thumbnails(photo_hash)


STAGED_MAX_AGE_SECONDS = 60 * 60


def _staged_entries() -> list[os.DirEntry[str]]:
    folder = os.path.dirname(thumbnail_path(STAGED_THUMBNAIL_DIR, "x", ""))
    try:
        return list(os.scandir(folder))
    except OSError:
        return []


def remove_staged_thumbnails(photo_hash: str) -> None:
    for entry in _staged_entries():
        if entry.name.startswith(f"{photo_hash}."):
            _remove_quietly(entry.path)


def remove_abandoned_staged_thumbnails(now: float | None = None) -> None:
    cutoff = (time.time() if now is None else now) - STAGED_MAX_AGE_SECONDS
    for entry in _staged_entries():
        try:
            abandoned = entry.stat().st_mtime < cutoff
        except OSError:
            continue
        if abandoned:
            _remove_quietly(entry.path)


def _remove_quietly(path: str) -> None:
    try:
        os.remove(path)
    except OSError:
        logger.warning("could not remove staged thumbnail %s", path)
