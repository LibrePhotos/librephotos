import os
from collections.abc import Iterable

from api.models.file import File
from api.models.photo import Photo
from api.photos.known_photos import FileState, KnownFile, is_the_file, state_of
from api.photos.library_drives import DriveAwayError


class UnknownFileError(DriveAwayError):
    pass


def recognise(photo: Photo, files: Iterable[File]) -> dict[str, FileState]:
    states: dict[str, FileState] = {}
    media_folders: set[str] = set()
    for file in sorted(files, key=lambda file: file.type == File.METADATA_FILE):
        state = state_of(file.path)
        if state is None:
            continue
        folder = os.path.dirname(file.path)
        sidecar = file.type == File.METADATA_FILE
        if not (sidecar and folder in media_folders) and not is_the_file(
            photo.owner,
            KnownFile(file.path, file.hash, file.indexed_mtime_ns, photo.added_on),
            file.path,
            state,
        ):
            raise UnknownFileError("the file is not the one LibrePhotos knows")
        if not sidecar:
            media_folders.add(folder)
        states[file.path] = state
    return states
