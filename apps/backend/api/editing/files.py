"""Where a photo's edit lives on disk.

Two files per edited photo, under ``MEDIA_ROOT/edits/`` and named after its
``image_hash`` like the thumbnails:

- ``<image_hash>.jpg``: the rendition, the edited picture at full size (sRGB,
  no metadata). It exists while the edit's ``rendition`` is ``ready``.
- ``<image_hash>.preview.jpg``: the render made during the save, at the size
  the big thumbnail needs. The thumbnails are made from it until the
  rendition is ready, and again whenever they are regenerated before then,
  so nothing renders the recipe again only to make a thumbnail.

Both are written to a part file beside them and moved into place, so a reader
never sees half a file. A save changes them, and the thumbnails, inside its
transaction; ``DiskChange`` keeps what it replaced until the transaction
commits and puts it back if it does not, so the disk shows what the database
says.
"""

from __future__ import annotations

import glob
import logging
import os
import re
import shutil
import uuid
from typing import TYPE_CHECKING, Final

import PIL.Image

from api.mime import CUT_EXTENSIONS as CUT_VIDEO_EXTENSIONS
from api.mime import JPEG_EXTENSION
from api.models.thumbnail import thumbnail_path

if TYPE_CHECKING:
    import numpy as np
    import numpy.typing as npt

logger = logging.getLogger(__name__)

EDITS_DIR: Final = "edits"
RENDITION_SUFFIX: Final = JPEG_EXTENSION
PREVIEW_SUFFIX: Final = ".preview" + JPEG_EXTENSION
# The rendition is what people look at and download: quality 92 with chroma
# subsampling, as a camera writes it. The preview is only a thumbnail's
# source, read once per thumbnail: kept close to lossless.
RENDITION_JPEG: Final[dict[str, int]] = {"quality": 92, "subsampling": 2}
PREVIEW_JPEG: Final[dict[str, int]] = {"quality": 95, "subsampling": 0}
# A file a save replaced, kept beside it until the save commits.
KEPT_SUFFIX: Final = ".kept"
CUT_INFIX: Final = ".trim"
CUT_EXTENSIONS: Final = tuple(sorted(CUT_VIDEO_EXTENSIONS))


def rendition_path(image_hash: str) -> str:
    """The rendition of the photo with ``image_hash``."""
    return thumbnail_path(EDITS_DIR, image_hash, RENDITION_SUFFIX)


def preview_path(image_hash: str) -> str:
    """The save's render of the photo with ``image_hash``."""
    return thumbnail_path(EDITS_DIR, image_hash, PREVIEW_SUFFIX)


def cut_path(image_hash: str, version: int, extension: str) -> str:
    return thumbnail_path(EDITS_DIR, image_hash, f"{CUT_INFIX}{version}{extension}")


def cut_on_disk(image_hash: str, version: int) -> str | None:
    for extension in CUT_EXTENSIONS:
        path = cut_path(image_hash, version, extension)
        if os.path.isfile(path):
            return path
    return None


def cuts_on_disk(image_hash: str) -> list[tuple[int, str]]:
    folder = os.path.dirname(cut_path(image_hash, 0, CUT_EXTENSIONS[0]))
    pattern = re.compile(
        re.escape(image_hash + CUT_INFIX)
        + r"(\d+)("
        + "|".join(re.escape(extension) for extension in CUT_EXTENSIONS)
        + r")"
    )
    found: list[tuple[int, str]] = []
    for path in glob.glob(
        os.path.join(glob.escape(folder), glob.escape(image_hash) + ".trim*")
    ):
        match = pattern.fullmatch(os.path.basename(path))
        if match is not None:
            found.append((int(match.group(1)), path))
    return sorted(found)


def latest_cut(image_hash: str) -> tuple[int, str] | None:
    cuts = cuts_on_disk(image_hash)
    return cuts[-1] if cuts else None


def remove_cuts(image_hash: str, below: int | None = None) -> None:
    for version, path in cuts_on_disk(image_hash):
        if below is None or version < below:
            remove(path)


def picture_on_disk(
    image_hash: str, version: int, rendition_ready: bool
) -> tuple[str, str] | None:
    rendition = rendition_path(image_hash)
    preview = preview_path(image_hash)
    tag = f"edit{version}"
    if rendition_ready and os.path.exists(rendition):
        return rendition, tag
    if os.path.exists(preview):
        return preview, f"{tag}-preview"
    if os.path.exists(rendition):
        return rendition, f"{tag}-earlier"
    return None


def write_part(pixels: npt.NDArray[np.uint8], final: str, jpeg: dict[str, int]) -> str:
    """Write ``pixels`` as a JPEG to a new part file beside ``final``; its path.

    ``move_into_place`` publishes it, ``remove`` drops it.
    """
    os.makedirs(os.path.dirname(final), exist_ok=True)
    part = f"{final}.{uuid.uuid4().hex}.part"
    PIL.Image.fromarray(pixels).save(part, "JPEG", **jpeg)
    return part


def move_into_place(part: str, final: str) -> None:
    os.replace(part, final)


def remove(path: str) -> None:
    """Delete ``path`` if it is there; a file that cannot go is only logged."""
    try:
        os.remove(path)
    except FileNotFoundError:
        pass
    except OSError:
        logger.warning("could not remove an edit file of %s", os.path.basename(path))


def remove_edit_files(image_hash: str) -> None:
    """Delete the rendition and the preview of the photo with ``image_hash``."""
    remove(rendition_path(image_hash))
    remove(preview_path(image_hash))
    remove_cuts(image_hash)


def edit_files_on_disk(image_hash: str) -> bool:
    return (
        os.path.exists(rendition_path(image_hash))
        or os.path.exists(preview_path(image_hash))
        or bool(cuts_on_disk(image_hash))
    )


def _keep_copy(path: str, kept: str) -> None:
    """``kept`` becomes a copy of ``path``: a hard link where the disk has them."""
    try:
        os.link(path, kept)
    except OSError:
        shutil.copy2(path, kept)


def _put_back(kept: str, path: str) -> None:
    """Return ``path`` to the file ``kept`` holds.

    A file the save never replaced is still a hard link of its kept copy, and
    renaming one link of a file onto another does nothing on POSIX: the copy
    would stay behind.
    """
    if os.path.exists(path) and os.path.samefile(kept, path):
        remove(kept)
    else:
        os.replace(kept, path)


class DiskChange:
    """The files one save changes, and how to undo it.

    ``keep`` is called before a file is replaced or made: an existing file is
    linked (or copied) beside itself, a missing one is remembered as missing.
    ``roll_back`` returns every kept path to how it was; with
    ``photo_gone`` (the photo was deleted meanwhile, its files with it) it
    removes them instead. ``discard`` drops the kept copies once the save
    committed.
    """

    def __init__(self) -> None:
        # (path, the kept copy or None when the path had no file).
        self._kept: list[tuple[str, str | None]] = []
        self._paths: set[str] = set()

    def keep(self, path: str) -> None:
        if path in self._paths:
            return
        self._paths.add(path)
        if not os.path.exists(path):
            self._kept.append((path, None))
            return
        kept = f"{path}.{uuid.uuid4().hex}{KEPT_SUFFIX}"
        _keep_copy(path, kept)
        self._kept.append((path, kept))

    def install(self, part: str, final: str) -> None:
        """Move ``part`` to ``final``, keeping what ``final`` was."""
        self.keep(final)
        move_into_place(part, final)

    def roll_back(self, photo_gone: bool) -> None:
        for path, kept in reversed(self._kept):
            if kept is None or photo_gone:
                remove(path)
                if kept is not None:
                    remove(kept)
                continue
            try:
                _put_back(kept, path)
            except OSError:
                logger.error(
                    "could not put back a file of an edit: %s", os.path.basename(path)
                )
        self._kept = []

    def discard(self) -> None:
        for _, kept in self._kept:
            if kept is not None:
                remove(kept)
        self._kept = []
