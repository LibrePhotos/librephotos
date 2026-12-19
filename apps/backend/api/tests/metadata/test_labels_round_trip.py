from unittest.mock import patch

from api.metadata import edits
from api.metadata.photo_reader import extract_exif_data, read_file_values
from api.metadata.tags import Tags
from api.models.photo import Photo
from api.models.photo_labels import file_labels_of
from api.models.user import User
from api.tests.metadata.exiftool_harness import RealExifToolTestCase
from api.tests.utils import create_test_user

SIDECAR = User.SaveMetadata.SIDECAR_FILE
MEDIA_FILE = User.SaveMetadata.MEDIA_FILE
MODES = (SIDECAR, MEDIA_FILE)


def run_now(func, *args):
    func(*args)


class LabelRoundTripTest(RealExifToolTestCase):
    def _photo(self, mode, name):
        user = create_test_user(save_metadata_to_disk=mode)
        return self.photo_for(self.make_image(".jpg", name), user)

    def _label(self, photo, field, value):
        with (
            patch("api.metadata.jobs.enqueue_task", run_now),
            self.captureOnCommitCallbacks(execute=True),
        ):
            edits.set_label(
                Photo.objects.filter(pk=photo.pk), field, value, photo.owner
            )

    def test_labels_read_back_as_the_scan_reads_them(self):
        for mode in MODES:
            with self.subTest(mode=mode):
                self.exiftool.writes.clear()
                photo = self._photo(mode, f"l-{mode}")

                self._label(photo, edits.COLOR_LABEL, "purple")
                self._label(photo, edits.PICK, "picked")

                self.assertEqual(
                    {"color_label": "purple", "pick": "picked"},
                    file_labels_of(read_file_values(photo)),
                )
                self.assertWritesLanded(expected=2)
                path = photo.main_file.path
                target = self.sidecar_of(path) if mode == SIDECAR else path
                found = self.read_tags(
                    target, "XMP-xmp:Label", "XMP-digiKam:ColorLabel"
                )
                self.assertEqual("Purple", found["XMP-xmp:Label"])
                self.assertEqual(6, int(found["XMP-digiKam:ColorLabel"]))

    def test_clearing_removes_the_tags(self):
        photo = self._photo(SIDECAR, "cleared")
        self._label(photo, edits.COLOR_LABEL, "red")
        self._label(photo, edits.PICK, "rejected")

        self._label(photo, edits.COLOR_LABEL, "none")
        self._label(photo, edits.PICK, "none")

        self.assertEqual(
            {"color_label": None, "pick": None},
            file_labels_of(read_file_values(photo)),
        )
        self.assertWritesLanded(expected=4)

    def test_the_scan_takes_lightroom_and_digikam_labels(self):
        user = create_test_user()
        lightroom = self.make_image(".jpg", "lightroom")
        self.tag(lightroom, "-XMP-xmp:Label=Green", "-XMP:Rating=-1")
        digikam = self.make_image(".jpg", "digikam")
        self.tag(digikam, "-XMP-digiKam:ColorLabel=5", "-XMP-digiKam:PickLabel=3")

        for path, expected in (
            (lightroom, ("green", "rejected")),
            (digikam, ("blue", "picked")),
        ):
            with self.subTest(path=path):
                photo = self.photo_for(path, user)
                extract_exif_data(photo)
                photo.refresh_from_db()
                self.assertEqual(expected, (photo.color_label, photo.pick))

    def test_a_label_set_in_librephotos_survives_a_rescan(self):
        photo = self._photo(User.SaveMetadata.OFF, "kept")
        self.tag(photo.main_file.path, "-XMP-xmp:Label=Red")
        self._label(photo, edits.COLOR_LABEL, "yellow")

        extract_exif_data(Photo.objects.get(pk=photo.pk))

        photo.refresh_from_db()
        self.assertEqual("yellow", photo.color_label)

    def test_restoring_from_the_file_takes_its_labels(self):
        photo = self._photo(User.SaveMetadata.OFF, "restored")
        self.tag(photo.main_file.path, "-XMP-xmp:Label=Green")
        self._label(photo, edits.COLOR_LABEL, "blue")
        self._label(photo, edits.PICK, "picked")

        edits.revert_all(Photo.objects.get(pk=photo.pk), photo.owner)

        photo.refresh_from_db()
        self.assertEqual(("green", "none"), (photo.color_label, photo.pick))

    def test_the_tags_are_real_exiftool_tags(self):
        path = self.make_image(".jpg", "names")
        self.tag(
            path,
            "-XMP-xmp:Label=Blue",
            "-XMP-digiKam:ColorLabel=5",
            "-XMP-digiKam:PickLabel=1",
        )
        found = self.read_tags(path, Tags.LABEL, Tags.COLOR_LABEL, Tags.PICK_LABEL)
        self.assertEqual("Blue", found[Tags.LABEL])
        self.assertEqual(5, int(found[Tags.COLOR_LABEL]))
        self.assertEqual(1, int(found[Tags.PICK_LABEL]))
