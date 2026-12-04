from __future__ import annotations

import os
import shutil
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from unittest import mock

from django.db import OperationalError

from api.jobs.payload import decode_args
from api.metadata import jobs, photo_writer
from api.metadata.jobs import (
    retry_keyword_writes,
    retry_rating_writes,
    retry_waiting_writes,
    write_photo_fields,
    write_photo_keywords,
    write_photo_ratings,
    write_waiting_edits,
    write_what_waited_for_the_drive,
)
from api.metadata.keyword_pending import KEYWORD_WRITE_MAX_FAILURES
from api.metadata.photo_writer import FIELD_WRITERS, write_photo_metadata_on_commit
from api.metadata.rating_claim import RATING_WRITE_MAX_FAILURES
from api.metadata.waiting_writes import (
    WAITING_WRITE_MAX_FAILURES,
    DriveNotConnectedError,
)
from api.metadata.writer import MetadataWriteError
from api.models import Photo, User
from api.models.person import Person
from api.models.photo_caption import PhotoCaption
from api.models.task_queue import QueuedTask
from api.models.waiting_write import WaitingWrite
from api.photos import right_drive
from api.runtime.drives import DriveIdentity
from api.tests.infra.any_drive import SeveralDrivesComputer
from api.tests.metadata.exiftool_harness import RealExifToolTestCase
from api.tests.utils import (
    create_test_face,
    create_test_library_drive,
    create_test_person,
    create_test_tag,
    create_test_user,
)

MEDIA_FILE = User.SaveMetadata.MEDIA_FILE
SIDECAR = User.SaveMetadata.SIDECAR_FILE
MINE = DriveIdentity("1A2B3C4D", "FOTOS")
STRANGER = DriveIdentity("99887766", "FOTOS")
RETRIES: dict[str, Callable[..., int]] = {
    f"api.metadata.jobs.{retry.__name__}": retry
    for retry in (retry_rating_writes, retry_keyword_writes, retry_waiting_writes)
}


class AnotherDriveCase(RealExifToolTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.computer = SeveralDrivesComputer(self)
        self.directory = self.computer.on_usb("Fotos")
        self.owner = create_test_user(
            scan_directory=self.directory,
            save_metadata_to_disk=MEDIA_FILE,
            save_face_tags_to_disk=True,
        )
        create_test_library_drive(self.owner, self.directory, *MINE)
        self.path = self.make_image(".jpg", "a")
        self.photo = self.photo_for(self.path, self.owner, thumbnails=True)
        self.photo.files.add(self.photo.main_file)

    def plug_in_the_stranger(self) -> None:
        self.computer.unplug()
        self.computer.on_usb("Fotos")
        shutil.copy2(
            os.path.join(self.computer.root, "drawer", "Fotos", "a.jpg"), self.path
        )
        self.computer.identities[self.computer.usb] = STRANGER
        right_drive.forget_drives()

    def plug_in_mine(self) -> None:
        if os.path.isdir(self.computer.usb):
            shutil.rmtree(self.computer.usb)
        self.computer.plug_in()
        self.computer.identities[self.computer.usb] = MINE
        right_drive.forget_drives()

    def drive_is_back(self) -> int:
        self.plug_in_mine()
        return self.sweep()

    def sweep(self) -> int:
        write_what_waited_for_the_drive()
        tasks = list(QueuedTask.objects.filter(func__in=RETRIES))
        for task in tasks:
            task.delete()
            RETRIES[task.func](*decode_args(task.args))
        return len(tasks)

    def waiting(self) -> list[str]:
        rows = WaitingWrite.objects.filter(photo=self.photo)
        return sorted(rows.values_list("field", flat=True))

    def value(self, tag: str) -> object:
        return self.read_tags(self.path, tag)[tag]

    def change(self, **fields: object) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(**fields)
        self.photo = Photo.objects.select_related("main_file", "owner").get(
            pk=self.photo.pk
        )


class EditWaitsForTheDriveTest(AnotherDriveCase):
    def edit_caption(self, caption: str) -> None:
        PhotoCaption.objects.update_or_create(
            photo=self.photo, defaults={"captions_json": {"user_caption": caption}}
        )

    def test_a_caption_is_not_written_into_the_strangers_file(self) -> None:
        self.edit_caption("Oma im Garten")
        self.plug_in_the_stranger()

        with self.assertUntouched(self.path):
            failures = write_photo_fields([self.photo.pk], "caption", False)
            self.assertEqual(0, self.sweep())

        self.assertEqual(1, failures)
        self.assertEqual(["caption"], self.waiting())
        self.assertEqual(1, self.drive_is_back())
        self.assertEqual("Oma im Garten", self.value("XMP-dc:Description"))
        self.assertEqual([], self.waiting())

    def test_the_failure_names_the_drive(self) -> None:
        self.plug_in_the_stranger()

        with self.assertRaisesMessage(
            MetadataWriteError,
            "This looks like another drive, not the one with your photos. LibrePhotos"
            " writes it to the file when the drive with your photos is back. If you"
            " copied them to a new drive, scan your photos once.",
        ):
            FIELD_WRITERS["caption"](self.photo, False)

        shutil.rmtree(self.computer.usb)
        right_drive.forget_drives()

        with self.assertRaisesMessage(
            MetadataWriteError,
            "The drive with this photo is not connected. LibrePhotos writes it to"
            " the file when the drive is back.",
        ):
            FIELD_WRITERS["caption"](self.photo, False)

    def test_a_sidecar_is_not_put_next_to_the_strangers_file(self) -> None:
        User.objects.filter(pk=self.owner.pk).update(save_metadata_to_disk=SIDECAR)
        self.edit_caption("Oma im Garten")
        self.plug_in_the_stranger()

        with self.assertUntouched(self.path):
            write_photo_fields([self.photo.pk], "caption", True)

        self.drive_is_back()
        sidecar = self.sidecar_of(self.path)
        self.assertEqual(
            {"XMP-dc:Description": "Oma im Garten"},
            self.read_tags(sidecar, "XMP-dc:Description"),
        )

    def test_each_kind_of_edit_waits_and_is_written_when_the_drive_is_back(
        self,
    ) -> None:
        self.change(
            exif_gps_lat=48.1,
            exif_gps_lon=11.5,
            timestamp=datetime(2001, 2, 3, 4, 5, 6, tzinfo=UTC),
            exif_timestamp=datetime(2001, 2, 3, 4, 5, 6, tzinfo=UTC),
            local_orientation=3,
        )
        person = create_test_person(
            name="Oma", kind=Person.KIND_USER, cluster_owner=self.owner
        )
        box = {"location_top": 5, "location_bottom": 30}
        create_test_face(
            photo=self.photo, person=person, location_left=5, location_right=30, **box
        )
        self.edit_caption("Oma im Garten")
        fields = ["caption", "date_taken", "face_tags", "location", "rights"]
        fields.append("rotation")
        self.plug_in_the_stranger()

        with self.assertUntouched(self.path):
            for field in fields:
                with self.subTest(field=field):
                    self.assertEqual(
                        1, write_photo_fields([self.photo.pk], field, False)
                    )

        self.assertEqual(fields, self.waiting())
        self.assertEqual(len(fields), self.drive_is_back())
        self.assertEqual([], self.waiting())
        self.assertAlmostEqual(48.1, float(str(self.value("GPS:GPSLatitude"))), 4)
        self.assertEqual(3, self.value("EXIF:Orientation"))
        self.assertEqual("2001:02:03 04:05:06", self.value("XMP:DateCreated"))
        self.assertIn("Oma", str(self.value("XMP:RegionInfo")))

    def test_an_edit_of_the_photo_itself_waits_too(self) -> None:
        self.plug_in_the_stranger()
        self.change(timestamp=datetime(2001, 2, 3, 4, 5, 6, tzinfo=UTC), rating=4)

        with self.assertUntouched(self.path):
            with self.captureOnCommitCallbacks(execute=True):
                write_photo_metadata_on_commit(self.photo, ["timestamp", "rating"])

        self.assertEqual(["date_taken"], self.waiting())
        self.assertEqual(2, self.drive_is_back())
        self.assertEqual("2001:02:03 04:05:06", self.value("XMP:DateCreated"))
        self.assertEqual(4, self.value("XMP:Rating"))

    def test_an_unplugged_drive_does_not_use_up_the_attempts(self) -> None:
        self.edit_caption("Oma im Garten")
        self.computer.unplug()
        right_drive.forget_drives()

        for _ in range(WAITING_WRITE_MAX_FAILURES + 1):
            write_photo_fields([self.photo.pk], "caption", False)
            retry_waiting_writes([self.photo.pk], "caption")
            self.assertEqual(0, self.sweep())

        self.assertEqual(0, WaitingWrite.objects.get().failures)
        self.drive_is_back()
        self.assertEqual("Oma im Garten", self.value("XMP-dc:Description"))

    def test_a_file_that_cannot_be_written_is_given_up_after_five_attempts(
        self,
    ) -> None:
        self.plug_in_the_stranger()
        write_photo_fields([self.photo.pk], "caption", False)
        self.plug_in_mine()
        with open(self.path, "wb") as handle:
            handle.write(b"this is not a JPEG")

        for attempt in range(1, WAITING_WRITE_MAX_FAILURES):
            self.sweep()
            self.assertEqual(attempt, WaitingWrite.objects.get().failures)
        self.sweep()

        self.assertEqual([], self.waiting())

    def test_an_edit_made_during_the_retry_keeps_waiting(self) -> None:
        self.edit_caption("Oma")
        self.plug_in_the_stranger()
        write_photo_fields([self.photo.pk], "caption", False)
        self.plug_in_mine()
        write_caption = FIELD_WRITERS["caption"]

        def edited_meanwhile(photo: Photo, use_sidecar: bool) -> None:
            write_caption(photo, use_sidecar)
            self.edit_caption("Oma im Garten")
            self.computer.identities[self.computer.usb] = STRANGER
            right_drive.forget_drives()
            write_photo_fields([photo.pk], "caption", False)

        with mock.patch.dict(FIELD_WRITERS, caption=edited_meanwhile):
            jobs._write_waiting(self.photo, False, "caption")

        self.assertEqual(["caption"], self.waiting())
        self.computer.identities[self.computer.usb] = MINE
        right_drive.forget_drives()
        self.sweep()
        self.assertEqual("Oma im Garten", self.value("XMP-dc:Description"))

    def test_turning_the_setting_off_ends_the_waiting(self) -> None:
        self.plug_in_the_stranger()
        write_photo_fields([self.photo.pk], "caption", False)
        write_photo_fields([self.photo.pk], "face_tags", False)
        User.objects.filter(pk=self.owner.pk).update(save_face_tags_to_disk=False)

        self.drive_is_back()

        self.assertEqual([], self.waiting())
        self.assertIsNone(self.value("XMP:RegionInfo"))

        self.plug_in_the_stranger_again()
        write_photo_fields([self.photo.pk], "caption", False)
        User.objects.filter(pk=self.owner.pk).update(
            save_metadata_to_disk=User.SaveMetadata.OFF
        )
        with self.assertUntouched(self.path):
            self.computer.identities[self.computer.usb] = MINE
            right_drive.forget_drives()
            self.sweep()
        self.assertEqual([], self.waiting())

    def plug_in_the_stranger_again(self) -> None:
        self.computer.identities[self.computer.usb] = STRANGER
        right_drive.forget_drives()

    def test_a_drive_pulled_out_during_the_write_is_noticed(self) -> None:
        self.edit_caption("Oma im Garten")
        self.change(rating=4)
        for field in ("caption", "rating"):
            with self.subTest(field=field):
                self.assertFalse(right_drive.on_wrong_drive(self.owner.pk, self.path))
                self.computer.unplug()

                with self.assertRaises(DriveNotConnectedError):
                    FIELD_WRITERS[field](self.photo, False)

                self.computer.plug_in()
                right_drive.forget_drives()

        self.assertEqual(2, self.sweep())
        self.assertEqual("Oma im Garten", self.value("XMP-dc:Description"))
        self.assertEqual(4, self.value("XMP:Rating"))


class KilledError(BaseException):
    pass


class RetryOfManyTest(AnotherDriveCase):
    def setUp(self) -> None:
        super().setUp()
        other = self.make_image(".jpg", "b")
        self.tag(other, "-EXIF:Artist=b")
        self.photos = sorted(
            [self.photo, self.photo_for(other, self.owner, thumbnails=True)],
            key=lambda photo: photo.pk,
        )
        self.ids = [photo.pk for photo in self.photos]
        self.plug_in_the_stranger()

    def edited_during_the_retry(self, field: str, *values: dict[str, object]) -> Photo:
        old, new = values
        Photo.objects.update(**old)
        write_photo_fields(self.ids, field, False)
        self.plug_in_mine()
        write = FIELD_WRITERS[field]
        started: list[uuid.UUID] = []

        def edited_meanwhile(photo: Photo, use_sidecar: bool) -> None:
            started.append(photo.pk)
            if len(started) == 1:
                (later,) = set(self.ids) - {photo.pk}
                Photo.objects.filter(pk=later).update(**new)
                fresh = Photo.objects.select_related("main_file", "owner").get(pk=later)
                write(fresh, use_sidecar)
            write(photo, use_sidecar)

        with mock.patch.dict(FIELD_WRITERS, {field: edited_meanwhile}):
            self.assertEqual(0, retry_waiting_writes(self.ids, field))
        self.assertEqual(2, len(started))
        self.assertFalse(WaitingWrite.objects.exists())
        return Photo.objects.select_related("main_file").get(pk=started[1])

    def test_a_place_set_during_the_retry_stays_in_the_file(self) -> None:
        photo = self.edited_during_the_retry(
            "location",
            {"exif_gps_lat": 10, "exif_gps_lon": 10},
            {"exif_gps_lat": 50, "exif_gps_lon": 50},
        )

        assert photo.main_file is not None
        tags = self.read_tags(photo.main_file.path, "GPS:GPSLatitude")
        self.assertEqual({"GPS:GPSLatitude": 50}, tags)

    def test_a_date_set_during_the_retry_stays_in_the_file(self) -> None:
        photo = self.edited_during_the_retry(
            "date_taken",
            {"timestamp": datetime(2001, 2, 3, 4, 5, 6, tzinfo=UTC)},
            {
                "timestamp": datetime(2020, 2, 3, 4, 5, 6, tzinfo=UTC),
                "exif_timestamp_offset": 120,
            },
        )

        assert photo.main_file is not None
        tags = self.read_tags(photo.main_file.path, "XMP:DateCreated")
        self.assertEqual({"XMP:DateCreated": "2020:02:03 04:05:06+02:00"}, tags)

    def test_more_than_one_run_holds_is_written_at_once(self) -> None:
        write_photo_fields(self.ids, "caption", False)
        sweeps = QueuedTask.objects.filter(func=jobs.WAITING_WRITES_FUNC)

        with mock.patch.object(jobs, "PENDING_WRITES_PER_RUN", 1):
            self.assertEqual(0, write_waiting_edits())
            self.assertFalse(sweeps.exists())
            self.plug_in_mine()
            self.assertEqual(1, write_waiting_edits())
            for rest in (1, 0):
                sweep = sweeps.get()
                sweep.delete()
                self.assertEqual(rest, write_waiting_edits(*decode_args(sweep.args)))

        self.assertFalse(sweeps.exists())
        retries = QueuedTask.objects.filter(func__in=RETRIES)
        queued = [decode_args(task.args)[0] for task in retries]
        self.assertCountEqual([[pk] for pk in self.ids], queued)


class TurnIsWrittenOnceTest(AnotherDriveCase):
    def setUp(self) -> None:
        super().setUp()
        self.change(local_orientation=8)
        self.plug_in_the_stranger()
        write_photo_fields([self.photo.pk], "rotation", False)
        self.plug_in_mine()

    def orientation(self) -> object:
        return self.value("EXIF:Orientation")

    def local_orientation(self) -> int:
        return Photo.objects.get(pk=self.photo.pk).local_orientation

    def after_the_write(self, error: BaseException) -> mock._patch[mock.MagicMock]:
        return mock.patch.object(
            photo_writer, "_adopt_written_orientation", side_effect=error
        )

    def test_not_again_after_a_worker_killed_behind_the_write(self) -> None:
        with self.after_the_write(KilledError()):
            with self.assertRaises(KilledError):
                retry_waiting_writes([self.photo.pk], "rotation")
        self.assertEqual(6, self.orientation())
        Photo.objects.update(file_writer=None, file_writer_until=None)

        retry_waiting_writes([self.photo.pk], "rotation")
        self.assertEqual(0, self.sweep())

        self.assertEqual(6, self.orientation())

    def test_not_again_after_an_error_behind_the_write(self) -> None:
        with self.after_the_write(OperationalError("locked")):
            self.assertEqual(1, retry_waiting_writes([self.photo.pk], "rotation"))

        self.assertEqual([], self.waiting())

    def test_not_when_the_drive_is_pulled_out_behind_the_write(self) -> None:
        def pulled_out(*args: object) -> None:
            self.computer.unplug()
            raise FileNotFoundError("pulled out")

        with mock.patch.object(photo_writer, "_adopt_written_orientation", pulled_out):
            self.assertEqual(1, retry_waiting_writes([self.photo.pk], "rotation"))

        self.assertEqual([], self.waiting())

    def test_a_refused_turn_is_tried_again_up_to_five_times(self) -> None:
        refused = MetadataWriteError(self.path, "refused")
        with mock.patch.object(photo_writer, "write_metadata", side_effect=refused):
            for attempt in range(1, WAITING_WRITE_MAX_FAILURES):
                self.sweep()
                self.assertEqual(attempt, WaitingWrite.objects.get().failures)

        self.sweep()

        self.assertEqual([], self.waiting())
        self.assertEqual((6, 1), (self.orientation(), self.local_orientation()))

    def test_a_refused_turn_is_tried_once_in_a_chain_of_full_runs(self) -> None:
        row = WaitingWrite.objects.get()
        refused = MetadataWriteError(self.path, "refused")
        with (
            mock.patch.object(photo_writer, "write_metadata", side_effect=refused),
            mock.patch.object(jobs, "PENDING_WRITES_PER_RUN", 1),
        ):
            self.assertEqual(1, write_waiting_edits())
            retry_waiting_writes([self.photo.pk], "rotation")
            QueuedTask.objects.filter(func__in=RETRIES).delete()
            next_run = QueuedTask.objects.get(func=jobs.WAITING_WRITES_FUNC)
            self.assertEqual(0, write_waiting_edits(*decode_args(next_run.args)))

        again = WaitingWrite.objects.get()
        self.assertEqual((row.pk, row.edit, 1), (again.pk, again.edit, again.failures))

    def test_a_turn_given_up_after_five_times(self) -> None:
        refused = MetadataWriteError(self.path, "refused")
        with mock.patch.object(photo_writer, "write_metadata", side_effect=refused):
            for _ in range(WAITING_WRITE_MAX_FAILURES):
                self.sweep()

        self.assertEqual([], self.waiting())
        self.assertEqual(8, self.local_orientation())


class PendingWritesWaitForTheDriveTest(AnotherDriveCase):
    def test_a_rating_waits_for_the_drive(self) -> None:
        self.change(rating=4)
        self.plug_in_the_stranger()

        with self.assertUntouched(self.path):
            for _ in range(RATING_WRITE_MAX_FAILURES + 1):
                self.assertEqual(1, write_photo_ratings([self.photo.pk], False))
            self.assertEqual(0, self.sweep())

        self.assertEqual(1, self.drive_is_back())
        self.assertEqual(4, self.value("XMP:Rating"))
        self.assertEqual(0, self.sweep())

    def test_a_keyword_waits_for_the_drive(self) -> None:
        create_test_tag(self.owner, name="Garten").photos.add(self.photo)
        self.plug_in_the_stranger()

        with self.assertUntouched(self.path):
            for _ in range(KEYWORD_WRITE_MAX_FAILURES + 1):
                self.assertEqual(
                    1, write_photo_keywords([self.photo.pk], ["Garten"], False)
                )
            self.assertEqual(0, self.sweep())

        self.assertEqual(1, self.drive_is_back())
        self.assertEqual(["Garten"], self.value("XMP-dc:Subject"))
        self.assertEqual(0, self.sweep())
