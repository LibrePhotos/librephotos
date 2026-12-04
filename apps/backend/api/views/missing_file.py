from rest_framework.exceptions import NotFound

from api.models import Photo
from api.photos.library_drives import drive_is_away

FILE_MISSING = "The photo's file is not on disk. Rescan its folder or restore the file."
DRIVE_NOT_CONNECTED = (
    "The drive with this photo is not connected. Plug it in and try again."
)


def missing_file(photo: Photo) -> NotFound:
    if drive_is_away(photo):
        return NotFound(DRIVE_NOT_CONNECTED, code="drive_not_connected")
    return NotFound(FILE_MISSING, code="file_missing")
