from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from api.faces.measures import measure_faces
from api.models import Face, User


class Command(BaseCommand):
    help = (
        "Measure the faces found before LibrePhotos stored how sharp a face's "
        "crop is and how large the face is in its photo: the sharpness comes "
        "from the stored crop, the relative size from the face's box and the "
        "big thumbnail. The Measure Faces upgrade task does the same once after "
        "the update. The face service is not needed, and the detector's "
        "confidence stays empty until the photo's faces are scanned again. "
        "Every user's faces, or one user's with --user."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--user", help="Only the faces of the user with this username"
        )

    def _progress(self, done: int, total: int) -> None:
        self.stdout.write(f"{done}/{total} photos measured")

    def handle(self, *args: Any, **options: Any) -> None:
        faces = Face.objects.all()
        if options["user"]:
            user = User.objects.filter(username=options["user"]).first()
            if user is None:
                raise CommandError(f"No user {options['user']!r}")
            faces = faces.owned_by(user)
        measured = measure_faces(faces, progress=self._progress)
        left = faces.unmeasured().count()
        summary = f"Measured {measured} face(s)"
        if left:
            summary += (
                f"; {left} face(s) could not be measured: no crop or big "
                "thumbnail to read, or the photo is being rendered (run it again later)"
            )
        self.stdout.write(self.style.SUCCESS(summary + "."))
