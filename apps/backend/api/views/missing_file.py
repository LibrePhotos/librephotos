from rest_framework.exceptions import NotFound

from api.models import Photo
from api.photos.right_drive import drive_problem, drive_problem_text

FILE_MISSING = "The photo's file is not on disk. Rescan its folder or restore the file."


def missing_file(photo: Photo) -> NotFound:
    problem = drive_problem(photo)
    if problem is not None:
        return NotFound(drive_problem_text(problem, "photo"), code=problem)
    return NotFound(FILE_MISSING, code="file_missing")
