from __future__ import annotations

import logging
from pathlib import Path

from librephotos.env import env_str

MARKER_NAME = "first-start"
DATABASE_PARTS = ("db", "librephotos.sqlite3")

logger = logging.getLogger(__name__)


def begin(data_dir: str) -> bool:
    if env_str("DB_BACKEND", "sqlite").lower() != "sqlite":
        return False
    marker = Path(data_dir, MARKER_NAME)
    if marker.exists():
        return True
    if Path(data_dir, *DATABASE_PARTS).exists():
        return False
    try:
        marker.touch()
    except OSError as error:
        logger.warning("Could not write %s: %s", marker, error)
    return True


def finish(data_dir: str) -> None:
    marker = Path(data_dir, MARKER_NAME)
    try:
        marker.unlink(missing_ok=True)
    except OSError as error:
        logger.warning("Could not delete %s: %s", marker, error)
