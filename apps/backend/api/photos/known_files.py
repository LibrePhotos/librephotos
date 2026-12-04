import os
import stat
from collections.abc import Iterable
from typing import NamedTuple

from api.models.file import File, content_hash
from api.models.photo import Photo
from api.photos.library_drives import DriveAwayError
from api.photos.media_files import calculate_hash


class UnknownFileError(DriveAwayError):
    pass


class FileState(NamedTuple):
    device: int
    size: int
    mtime_ns: int


def state_of(path: str) -> FileState | None:
    try:
        found = os.stat(path)
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(found.st_mode):
        return None
    return FileState(found.st_dev, found.st_size, found.st_mtime_ns)


def recognise(photo: Photo, files: Iterable[File]) -> dict[str, FileState]:
    states: dict[str, FileState] = {}
    media_folders: set[str] = set()
    for file in sorted(files, key=lambda file: file.type == File.METADATA_FILE):
        state = state_of(file.path)
        if state is None:
            continue
        folder = os.path.dirname(file.path)
        sidecar = file.type == File.METADATA_FILE
        if not (sidecar and folder in media_folders) and not (
            _written_here(photo, file, state) or _same_content(photo, file)
        ):
            raise UnknownFileError("the file is not the one LibrePhotos knows")
        if not sidecar:
            media_folders.add(folder)
        states[file.path] = state
    return states


def _written_here(photo: Photo, file: File, state: FileState) -> bool:
    return (
        state.mtime_ns == file.indexed_mtime_ns
        and state.mtime_ns > photo.added_on.timestamp() * 1e9
    )


def _same_content(photo: Photo, file: File) -> bool:
    return content_hash(calculate_hash(photo.owner, file.path)) == content_hash(
        file.hash
    )
