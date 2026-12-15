import os
import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from api.directory_watcher import scan_jobs
from api.jobs.upload_followups import FOLLOWUP_STEPS, FollowupRun, stack_bursts
from api.metadata.reader import MetadataReadError
from api.metadata.tags import Tags
from api.models import LongRunningJob, Photo, PhotoStack
from api.models.photo import BurstState
from api.stacks import new_bursts
from api.stacks.burst_rules import (
    BurstRuleTypes,
    get_all_predefined_burst_rules,
    get_default_burst_detection_rules,
)
from api.stacks.detection import detect_burst_sequences
from api.stacks.new_bursts import has_new_photos, stack_new_bursts, stack_new_bursts_job
from api.tests.utils import (
    TEST_MEDIA_ROOT,
    create_test_file,
    create_test_job,
    create_test_photo,
    create_test_stack,
    create_test_user,
)

NOON = datetime(2026, 12, 1, 12, tzinfo=UTC)
CONTINUOUS = 1


class NewBurstsCase(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.drive: dict[str, object] = {}
        self.read: list[str] = []
        patcher = patch("api.stacks.detection.get_metadata", self.tags)
        patcher.start()
        self.addCleanup(patcher.stop)

    def tags(self, path, tags, **kwargs):
        name = os.path.basename(path)
        self.read.append(name)
        value = self.drive.get(name)
        if isinstance(value, Exception):
            raise value
        return [value if tag == Tags.CONTINUOUS_DRIVE else None for tag in tags]

    def frame(self, name: str, seconds: float, drive: object = CONTINUOUS, **fields):
        self.drive[f"{name}.jpg"] = drive
        taken = NOON + timedelta(seconds=int(seconds))
        return create_test_photo(
            owner=self.user,
            main_file=create_test_file(
                os.path.join(TEST_MEDIA_ROOT, f"{name}.jpg"), self.user, name.encode()
            ),
            exif_timestamp=taken,
            exif_timestamp_subsec=f"{round(seconds % 1 * 10)}",
            camera_model="Canon EOS R5",
            metadata_read_at=NOON,
            **fields,
        )

    def run_it(self) -> int:
        return stack_new_bursts(self.user, lambda: None)

    def stacks(self) -> list[list[str]]:
        return sorted(
            sorted(
                os.path.splitext(os.path.basename(path))[0]
                for path in stack.photos.values_list("main_file__path", flat=True)
            )
            for stack in PhotoStack.objects.filter(owner=self.user)
        )

    def states(self) -> set[int | None]:
        return set(Photo.objects.values_list("burst_state", flat=True))


class StackNewBurstsTest(NewBurstsCase):
    def test_a_burst_is_stacked_and_settled(self) -> None:
        for number in range(3):
            self.frame(f"burst{number}", number / 2)
        self.frame("later", 60)
        self.assertEqual(1, self.run_it())
        self.assertEqual([["burst0", "burst1", "burst2"]], self.stacks())
        self.assertEqual({None}, self.states())

    def test_only_photos_with_another_beside_them_are_read(self) -> None:
        self.frame("a", 0)
        self.frame("b", 0.5)
        self.frame("alone", 600)
        self.run_it()
        self.assertEqual({"a.jpg", "b.jpg"}, set(self.read))

    def test_a_burst_that_comes_in_one_by_one_ends_in_one_stack(self) -> None:
        for number in range(4):
            self.frame(f"burst{number}", number)
            self.run_it()
        self.assertEqual([["burst0", "burst1", "burst2", "burst3"]], self.stacks())

    def test_a_burst_named_by_its_files_is_stacked(self) -> None:
        self.frame("IMG_20261201_120000_BURST1", 0, drive=None)
        self.frame("IMG_20261201_120000_BURST2", 1, drive=None)
        self.run_it()
        self.assertEqual(1, len(self.stacks()))

    def test_a_burst_across_two_batches_is_one_stack(self) -> None:
        for number in range(5):
            self.frame(f"burst{number}", number)
        with patch.object(new_bursts, "BATCH", 2):
            self.run_it()
        self.assertEqual(5, len(self.stacks()[0]))

    def test_photos_of_an_older_library_are_left_alone(self) -> None:
        self.frame("a", 0, burst_state=None)
        self.frame("b", 1, burst_state=None)
        self.assertFalse(has_new_photos(self.user))
        self.assertEqual(0, self.run_it())
        self.assertEqual([], self.stacks())

    def test_old_photos_are_stacked_only_with_a_new_one_of_their_burst(self) -> None:
        self.frame("old1", 0, burst_state=None)
        self.frame("old2", 1, burst_state=None)
        self.frame("other", 1.5, drive=None)
        self.run_it()
        self.assertEqual([], self.stacks())
        self.frame("new", 2)
        self.run_it()
        self.assertEqual([["new", "old1", "old2"]], self.stacks())

    def test_a_frame_between_two_stacks_of_the_time_rule_joins_them(self) -> None:
        self.user.burst_detection_rules = [
            {**rule, "enabled": rule["rule_type"] == BurstRuleTypes.TIMESTAMP_PROXIMITY}
            for rule in get_all_predefined_burst_rules()
        ]
        self.user.save()
        for name, second in (("a", 0), ("b", 1), ("d", 4), ("e", 5)):
            self.frame(name, second, drive=None)
        self.run_it()
        self.assertEqual([["a", "b"], ["d", "e"]], self.stacks())
        self.frame("c", 2.5, drive=None)
        self.run_it()
        self.assertEqual([["a", "b", "c", "d", "e"]], self.stacks())

    def test_a_camera_burst_half_outside_the_window_keeps_to_itself(self) -> None:
        self.user.burst_detection_rules = [
            {
                **rule,
                "enabled": rule["enabled"]
                or rule["rule_type"] == BurstRuleTypes.TIMESTAMP_PROXIMITY,
            }
            for rule in get_default_burst_detection_rules()
        ]
        self.user.save()
        self.frame("x", 2.5)
        self.frame("y", 4.2)
        self.run_it()
        self.assertEqual([["x", "y"]], self.stacks())
        self.frame("n", 0.9, drive=None)
        self.frame("m", 0, drive=None)
        self.run_it()
        self.assertEqual([["m", "n"], ["x", "y"]], self.stacks())

    def test_an_archived_photo_is_left_out(self) -> None:
        self.frame("a", 0)
        self.frame("b", 1, archived=True)
        self.run_it()
        self.assertEqual([], self.stacks())

    def test_the_time_rule_leaves_bursts_the_camera_marked_alone(self) -> None:
        self.user.burst_detection_rules = [
            {
                **rule,
                "enabled": rule["enabled"]
                or rule["rule_type"] == BurstRuleTypes.TIMESTAMP_PROXIMITY,
            }
            for rule in get_default_burst_detection_rules()
        ]
        self.user.save()

        def sequence_numbers(path, tags, **kwargs):
            digit = os.path.basename(path)[1]
            number = int(digit) if digit.isdigit() else None
            return [number if "SequenceNumber" in tag else None for tag in tags]

        with patch("api.stacks.detection.get_metadata", sequence_numbers):
            for second, name in enumerate(("a1", "a2", "b1", "b2")):
                self.frame(name, second)
            self.run_it()
            self.assertEqual([["a1", "a2"], ["b1", "b2"]], self.stacks())
            self.frame("c", 1.5)
            self.run_it()
        self.assertEqual([["a1", "a2"], ["b1", "b2"]], self.stacks())

    def test_hidden_and_trashed_photos_wait(self) -> None:
        self.frame("a", 0)
        self.frame("hidden", 1, hidden=True)
        self.frame("trashed", 1.5, in_trashcan=True)
        self.run_it()
        self.assertEqual([], self.stacks())
        waiting = Photo.objects.filter(burst_state=BurstState.NEW)
        self.assertEqual(2, waiting.count())

    def test_a_photo_that_cannot_be_read_is_looked_at_next_time(self) -> None:
        self.frame("a", 0)
        self.frame("b", 1)
        self.drive["b.jpg"] = MetadataReadError("no answer")
        self.run_it()
        self.assertEqual([], self.stacks())
        self.drive["b.jpg"] = CONTINUOUS
        self.run_it()
        self.assertEqual([["a", "b"]], self.stacks())

    def test_with_every_rule_off_nothing_is_looked_at(self) -> None:
        self.user.burst_detection_rules = []
        self.user.save()
        self.frame("a", 0)
        self.assertFalse(has_new_photos(self.user))
        self.run_it()
        self.assertEqual({BurstState.NEW}, self.states())

    def test_the_time_rule_counts_when_it_is_on(self) -> None:
        self.user.burst_detection_rules = [
            {**rule, "enabled": rule["rule_type"] == BurstRuleTypes.TIMESTAMP_PROXIMITY}
            for rule in get_all_predefined_burst_rules()
        ]
        self.user.save()
        self.frame("a", 0, drive=None)
        self.frame("b", 1, drive=None)
        self.run_it()
        self.assertEqual([["a", "b"]], self.stacks())


class WhatTheUserDidTest(NewBurstsCase):
    def setUp(self) -> None:
        super().setUp()
        self.first = self.frame("a", 0)
        self.second = self.frame("b", 1)
        self.run_it()
        self.stack = PhotoStack.objects.get()
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_a_cover_they_picked_stays(self) -> None:
        self.stack.primary_photo = self.first
        self.stack.save()
        self.frame("c", 2)
        self.run_it()
        self.stack.refresh_from_db()
        self.assertEqual(3, self.stack.photos.count())
        self.assertEqual(self.first, self.stack.primary_photo)

    def test_a_burst_they_unstacked_stays_apart(self) -> None:
        self.client.delete(f"/api/stacks/{self.stack.pk}/delete/")
        self.frame("c", 2)
        self.frame("d", 3)
        self.run_it()
        self.assertEqual([["c", "d"]], self.stacks())

    def test_a_photo_they_took_out_stays_out(self) -> None:
        self.frame("c", 2)
        self.run_it()
        answer = self.client.post(
            f"/api/stacks/{self.stack.pk}/remove/",
            {"photo_hashes": [self.first.image_hash]},
            format="json",
        )
        self.assertEqual(200, answer.status_code)
        self.frame("d", 3)
        self.run_it()
        self.assertEqual([["b", "c", "d"]], self.stacks())

    def test_photos_in_a_stack_of_their_own_making_stay_there(self) -> None:
        mine = [self.frame("x", 2), self.frame("y", 3)]
        manual = create_test_stack(self.user, stack_type=PhotoStack.StackType.MANUAL)
        manual.photos.add(*mine)
        self.run_it()
        self.assertEqual([["a", "b"], ["x", "y"]], self.stacks())

    def test_a_cover_in_the_trash_does_not_hide_the_rest(self) -> None:
        for field in ("in_trashcan", "hidden", "archived"):
            with self.subTest(field):
                Photo.objects.update(in_trashcan=False, hidden=False, archived=False)
                self.stack.primary_photo = self.second
                self.stack.save()
                Photo.objects.filter(pk=self.second.pk).update(**{field: True})
                self.frame(f"more-{field}", 1.5)
                self.run_it()
                self.stack.refresh_from_db()
                self.assertNotEqual(self.second, self.stack.primary_photo)

    def test_a_picked_cover_stays_when_a_frame_brings_two_bursts_together(self) -> None:
        self.frame("e", 6)
        last = self.frame("f", 7)
        self.run_it()
        theirs = last.stacks.get()
        theirs.primary_photo = last
        theirs.save()
        self.stack.primary_photo = self.first
        self.stack.save()
        Photo.objects.filter(pk=self.first.pk).update(hidden=True)
        self.frame("c", 3)
        self.frame("d", 4.5)
        self.run_it()
        self.assertEqual(1, PhotoStack.objects.count())
        self.assertEqual(last, PhotoStack.objects.get().primary_photo)

    def test_one_taken_apart_while_the_job_reads_stays_apart(self) -> None:
        self.frame("c", 2)

        def unstack_meanwhile(path, tags, **kwargs):
            PhotoStack.objects.filter(pk=self.stack.pk).exists() and self.client.delete(
                f"/api/stacks/{self.stack.pk}/delete/"
            )
            return self.tags(path, tags)

        with patch("api.stacks.detection.get_metadata", unstack_meanwhile):
            self.run_it()
        self.assertEqual([], self.stacks())

    def test_detect_photo_stacks_brings_it_back(self) -> None:
        self.client.delete(f"/api/stacks/{self.stack.pk}/delete/")
        detect_burst_sequences(self.user)
        self.assertEqual([["a", "b"]], self.stacks())
        self.assertEqual({None}, self.states())


class WhenItRunsTest(NewBurstsCase):
    def queued(self) -> list[int]:
        with patch.object(scan_jobs, "enqueue_followup") as followup:
            scan_jobs._queue_burst_followup(self.user)
        return [call.args[1] for call in followup.call_args_list]

    def test_after_a_scan_that_found_photos(self) -> None:
        self.assertNotIn(LongRunningJob.JOB_DETECT_STACKS, self.queued())
        self.frame("a", 0)
        self.assertIn(LongRunningJob.JOB_DETECT_STACKS, self.queued())

    def test_after_an_upload(self) -> None:
        self.assertIn(stack_bursts, FOLLOWUP_STEPS)
        self.frame("a", 0)
        self.frame("b", 1)
        stack_bursts(
            FollowupRun(user=self.user, photos_added=True, heartbeat=lambda: None)
        )
        self.assertEqual([["a", "b"]], self.stacks())

    def test_the_job_says_how_many_it_found(self) -> None:
        self.frame("a", 0)
        self.frame("b", 1)
        job = create_test_job(
            started_by=self.user,
            job_type=LongRunningJob.JOB_DETECT_STACKS,
            job_id=str(uuid.uuid4()),
            finished=False,
        )
        stack_new_bursts_job(self.user, job.job_id)
        job.refresh_from_db()
        self.assertTrue(job.finished)
        self.assertEqual(1, job.result["stacks_found"])

    def test_the_job_says_when_it_failed(self) -> None:
        job = create_test_job(
            started_by=self.user,
            job_type=LongRunningJob.JOB_DETECT_STACKS,
            job_id=str(uuid.uuid4()),
            finished=False,
        )
        with patch.object(new_bursts, "stack_new_bursts", side_effect=RuntimeError):
            stack_new_bursts_job(self.user, job.job_id)
        job.refresh_from_db()
        self.assertTrue(job.failed)
