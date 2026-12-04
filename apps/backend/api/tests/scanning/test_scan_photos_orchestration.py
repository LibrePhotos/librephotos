import datetime
import os
import tempfile
import uuid
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone

from api.directory_watcher import scan_jobs
from api.directory_watcher.scan_jobs import scan_photos
from api.directory_watcher.utils import update_scan_counter
from api.jobs.store import add as real_add
from api.models import LongRunningJob, Photo, QueuedTask
from api.runtime.ml_models import download_models
from api.tests.utils import create_test_job, create_test_photo, create_test_user


class Chained:
    def __init__(self, appended):
        self.appended = appended


class TaskRecorder:
    def __init__(self, calls):
        self.calls = calls
        self.by_pk = {}
        self.chained = []

    def __call__(self, func, args=(), kwargs=None, placement=None):
        call = (func, tuple(args), dict(kwargs or {}))
        self.calls.append(call)
        task = real_add(func, args, kwargs, placement)
        if task is not None:
            self.by_pk[task.pk] = call
            after = placement.after if placement is not None else None
            if after is not None:
                if not self.chained:
                    self.chained.append(self.by_pk[after.pk])
                self.chained.append(call)
        return task

    def funcs(self):
        return [call[0] for call in self.calls]

    def find(self, func):
        return [call for call in self.calls if call[0] is func]

    def chain(self):
        return Chained(self.chained) if self.chained else None


class ScanPhotosCharacterizationBase(TestCase):
    def setUp(self):
        self.media_root = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_root.cleanup)
        self.scan_dir = os.path.join(self.media_root.name, "photos")
        os.makedirs(self.scan_dir, exist_ok=True)
        self.user = create_test_user()
        self.user.scan_directory = self.scan_dir
        self.user.save(update_fields=["scan_directory"])
        self.job_id = str(uuid.uuid4())
        self.tasks = []

    def run_scan(
        self,
        *,
        walk_result=None,
        full_scan=False,
        scan_directory="",
        scan_files=None,
        select_groups=None,
        walk_directory_side_effect=None,
        job_id=None,
        flags=None,
        finish_work=False,
        force_files=False,
        models_exist=True,
    ):
        """Run ``scan_photos`` with every external effect recorded/mocked.

        ``walk_result`` is the list of paths the walker appends to ``photo_list``.
        ``finish_work`` then reports every queued unit of work as done, the way
        the ``handle_file_group`` workers would, so the job reaches its target.
        Returns a dict with the recorder handles used by the assertions.
        """
        walk_result = walk_result or []
        recorder = TaskRecorder(self.tasks)

        def fake_walk(target, photo_list, excluded=()):
            if walk_directory_side_effect is not None:
                raise walk_directory_side_effect
            photo_list.extend(walk_result)
            return []

        settings_overrides = {
            "MEDIA_ROOT": self.media_root.name,
            "FEATURE_SCENE_CLASSIFICATION": False,
            "FEATURE_REVERSE_GEOCODING": False,
            "FEATURE_FACE_DETECTION": False,
        }
        settings_overrides.update(flags or {})

        select_patch = (
            patch.object(scan_jobs, "_select_groups_to_process", select_groups)
            if select_groups is not None
            else patch.object(
                scan_jobs,
                "_select_groups_to_process",
                wraps=scan_jobs._select_groups_to_process,
            )
        )

        with override_settings(**settings_overrides):
            with (
                patch("api.jobs.store.add", recorder),
                patch(
                    "api.runtime.ml_models.do_all_models_exist",
                    return_value=models_exist,
                ),
                self.captureOnCommitCallbacks(execute=True),
                patch.object(
                    scan_jobs, "walk_directory", side_effect=fake_walk
                ) as walk_directory,
                patch.object(
                    scan_jobs, "walk_files", side_effect=fake_walk
                ) as walk_files,
                patch.object(scan_jobs, "photo_scanner") as photo_scanner,
                patch.object(scan_jobs, "backfill_missing_aspect_ratios") as backfill,
                patch.object(scan_jobs.db.connections, "close_all"),
                select_patch as select_mock,
            ):
                scan_photos(
                    self.user,
                    full_scan,
                    job_id or self.job_id,
                    scan_directory=scan_directory,
                    scan_files=scan_files,
                    force_files=force_files,
                )
                if finish_work:
                    self.finish_queued_work(job_id)

        return {
            "tasks": recorder,
            "walk_directory": walk_directory,
            "walk_files": walk_files,
            "photo_scanner": photo_scanner,
            "backfill": backfill,
            "select": select_mock,
            "chain": recorder.chain(),
        }

    def job(self, job_id=None):
        return LongRunningJob.objects.get(job_id=job_id or self.job_id)

    def finish_queued_work(self, job_id=None, units=None):
        """Report ``units`` (default: all remaining) queued items as done."""
        job = self.job(job_id)
        if units is None:
            units = job.progress_target - job.progress_current
        for _ in range(units):
            update_scan_counter(job.job_id)


class WalkerSelectionTest(ScanPhotosCharacterizationBase):
    def test_walk_directory_used_with_user_scan_directory_by_default(self):
        res = self.run_scan()
        res["walk_directory"].assert_called_once()
        self.assertEqual(res["walk_directory"].call_args[0][0], self.scan_dir)
        res["walk_files"].assert_not_called()

    def test_explicit_scan_directory_overrides_user_default(self):
        other = os.path.join(self.media_root.name, "other")
        res = self.run_scan(scan_directory=other)
        self.assertEqual(res["walk_directory"].call_args[0][0], other)

    def test_scan_files_uses_walk_files_and_skips_walk_directory(self):
        files = ["/p/a.jpg"]
        res = self.run_scan(scan_files=files, walk_result=files)
        res["walk_files"].assert_called_once()
        self.assertEqual(res["walk_files"].call_args[0][0], files)
        res["walk_directory"].assert_not_called()

    def test_empty_scan_files_list_falls_back_to_walk_directory(self):
        """``scan_files=[]`` is falsy, so the directory walker is used."""
        res = self.run_scan(scan_files=[])
        res["walk_directory"].assert_called_once()
        res["walk_files"].assert_not_called()


class GroupingAndQueueingTest(ScanPhotosCharacterizationBase):
    def test_raw_and_jpeg_variants_queued_as_one_group(self):
        res = self.run_scan(
            walk_result=["/p/IMG_1.jpg", "/p/IMG_1.CR2", "/p/IMG_2.jpg"]
        )
        group_tasks = res["tasks"].find(scan_jobs.handle_file_group)
        self.assertEqual(len(group_tasks), 2)
        queued_paths = sorted(sorted(call[1][1]) for call in group_tasks)
        self.assertEqual(
            queued_paths, [["/p/IMG_1.CR2", "/p/IMG_1.jpg"], ["/p/IMG_2.jpg"]]
        )

    def test_group_tasks_carry_user_and_job(self):
        res = self.run_scan(walk_result=["/p/a.jpg", "/p/b.jpg"])
        group_tasks = res["tasks"].find(scan_jobs.handle_file_group)
        self.assertEqual(len(group_tasks), 2)
        for _func, args, kwargs in group_tasks:
            self.assertNotIn("group", kwargs)
            self.assertIs(args[0], self.user)
            self.assertEqual(args[2], self.job_id)

    def test_metadata_only_scan_calls_photo_scanner_directly(self):
        res = self.run_scan(walk_result=["/p/a.xmp", "/p/b.XMP"])
        self.assertEqual(res["photo_scanner"].call_count, 2)
        self.assertEqual(res["tasks"].find(scan_jobs.handle_file_group), [])
        called_paths = sorted(c[0][3] for c in res["photo_scanner"].call_args_list)
        self.assertEqual(called_paths, ["/p/a.xmp", "/p/b.XMP"])

    def test_sidecars_ride_in_their_photos_file_group(self):
        """A sidecar is ingested with its photo, never raced against it."""
        res = self.run_scan(
            walk_result=[
                "/p/a.jpg",
                "/p/b.jpg",
                "/p/c.jpg",
                "/p/a.xmp",
                "/p/b.jpg.xmp",
                "/p/C.XMP",
            ]
        )
        res["photo_scanner"].assert_not_called()
        queued = sorted(
            sorted(call[1][1])
            for call in res["tasks"].find(scan_jobs.handle_file_group)
        )
        self.assertEqual(
            queued,
            [
                ["/p/C.XMP", "/p/c.jpg"],
                ["/p/a.jpg", "/p/a.xmp"],
                ["/p/b.jpg", "/p/b.jpg.xmp"],
            ],
        )

    def test_sidecar_joins_only_the_group_with_its_exact_stem(self):
        res = self.run_scan(
            walk_result=["/p/IMG_1.jpg", "/p/IMG_10.jpg", "/p/IMG_1.xmp"]
        )
        queued = sorted(
            sorted(call[1][1])
            for call in res["tasks"].find(scan_jobs.handle_file_group)
        )
        self.assertEqual(queued, [["/p/IMG_1.jpg", "/p/IMG_1.xmp"], ["/p/IMG_10.jpg"]])

    def test_dotted_stem_sidecar_prefers_the_full_stem_group(self):
        """``my.photo.xmp`` belongs to ``my.photo.jpg``, not to ``my.jpg``."""
        res = self.run_scan(
            walk_result=["/p/my.photo.jpg", "/p/my.jpg", "/p/my.photo.xmp"]
        )
        queued = sorted(
            sorted(call[1][1])
            for call in res["tasks"].find(scan_jobs.handle_file_group)
        )
        self.assertEqual(
            queued, [["/p/my.jpg"], ["/p/my.photo.jpg", "/p/my.photo.xmp"]]
        )

    def test_orphan_sidecars_are_scanned_directly_alongside_image_groups(self):
        """A sidecar whose photo is not in this scan has nothing to wait for."""
        res = self.run_scan(walk_result=["/p/a.jpg", "/p/elsewhere.xmp"])
        self.assertEqual(len(res["tasks"].find(scan_jobs.handle_file_group)), 1)
        self.assertEqual(
            [c[0][3] for c in res["photo_scanner"].call_args_list],
            ["/p/elsewhere.xmp"],
        )

    def test_images_without_metadata_scan_no_metadata(self):
        res = self.run_scan(walk_result=["/p/a.jpg"])
        res["photo_scanner"].assert_not_called()

    def test_skipped_group_skips_its_sidecar_too(self):
        """When the selector drops a group, its unchanged sidecar is not rescanned."""
        res = self.run_scan(
            walk_result=["/p/a.jpg", "/p/a.xmp"],
            select_groups=lambda *a, **kw: [],
        )
        self.assertEqual(res["tasks"].find(scan_jobs.handle_file_group), [])
        res["photo_scanner"].assert_not_called()


class ProgressAndCompletionTest(ScanPhotosCharacterizationBase):
    def test_progress_target_counts_groups_plus_orphan_metadata_files(self):
        self.run_scan(
            walk_result=["/p/a.jpg", "/p/a.cr2", "/p/b.jpg", "/p/a.xmp", "/p/z.xmp"]
        )
        job = self.job()
        # 2 image groups (a.xmp rides with a.jpg) + 1 orphan metadata file
        self.assertEqual(job.progress_target, 3)
        self.assertEqual(job.progress_current, 0)

    def test_empty_scan_marks_job_finished_immediately(self):
        self.run_scan(walk_result=[])
        job = self.job()
        self.assertEqual(job.progress_target, 0)
        self.assertTrue(job.finished)
        self.assertIsNotNone(job.finished_at)
        self.assertFalse(job.failed)

    def test_scan_with_work_left_does_not_finish_the_job(self):
        self.run_scan(walk_result=["/p/a.jpg"])
        self.assertFalse(self.job().finished)

    def test_job_row_is_created_and_started(self):
        self.run_scan(walk_result=["/p/a.jpg"])
        job = self.job()
        self.assertEqual(job.job_type, LongRunningJob.JOB_SCAN_PHOTOS)
        self.assertEqual(job.started_by_id, self.user.id)
        self.assertIsNotNone(job.started_at)

    def test_existing_job_row_is_reused(self):
        create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            queued_at=timezone.now(),
        )
        self.run_scan(walk_result=[])
        self.assertEqual(LongRunningJob.objects.filter(job_id=self.job_id).count(), 1)

    def test_backfill_missing_aspect_ratios_runs_for_the_user(self):
        res = self.run_scan(walk_result=["/p/a.jpg"])
        res["backfill"].assert_called_once_with(self.user)


class LastScanBaselineTest(ScanPhotosCharacterizationBase):
    def test_selector_receives_latest_finished_scan_as_baseline(self):
        older = create_test_job(
            started_by=self.user,
            job_id=str(uuid.uuid4()),
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            queued_at=timezone.now(),
            started_at=timezone.now() - datetime.timedelta(days=2, hours=1),
            finished=True,
            result={"library_scan": True},
            finished_at=timezone.now() - datetime.timedelta(days=2),
        )
        newest = create_test_job(
            started_by=self.user,
            job_id=str(uuid.uuid4()),
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            queued_at=timezone.now(),
            started_at=timezone.now() - datetime.timedelta(hours=1),
            finished=True,
            result={"library_scan": True},
            finished_at=timezone.now(),
        )
        res = self.run_scan(walk_result=["/p/a.jpg"])
        _group_items, _known, full_scan, last_scan = res["select"].call_args[0]
        self.assertFalse(full_scan)
        self.assertEqual(last_scan.pk, newest.pk)
        self.assertNotEqual(last_scan.pk, older.pk)

    def test_a_scan_cancelled_before_it_started_is_not_a_baseline(self):
        # Its row is written when it is queued; cancelled while it waited it
        # finished without starting, and saw no files.
        ran = create_test_job(
            started_by=self.user,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            started_at=timezone.now() - datetime.timedelta(days=1, hours=1),
            finished=True,
            result={"library_scan": True},
            finished_at=timezone.now() - datetime.timedelta(days=1),
        )
        never_started = create_test_job(
            started_by=self.user, job_type=LongRunningJob.JOB_SCAN_PHOTOS
        )
        never_started.cancel()

        res = self.run_scan(walk_result=["/p/a.jpg"])

        self.assertEqual(res["select"].call_args[0][3].pk, ran.pk)

    def test_no_previous_scan_gives_none_baseline(self):
        res = self.run_scan(walk_result=["/p/a.jpg"])
        self.assertIsNone(res["select"].call_args[0][3])

    def test_unfinished_previous_scan_is_not_a_baseline(self):
        create_test_job(
            started_by=self.user,
            job_id=str(uuid.uuid4()),
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            queued_at=timezone.now(),
            finished=False,
        )
        res = self.run_scan(walk_result=["/p/a.jpg"])
        self.assertIsNone(res["select"].call_args[0][3])

    def test_other_users_finished_scan_is_not_a_baseline(self):
        other_user = create_test_user()
        create_test_job(
            started_by=other_user,
            job_id=str(uuid.uuid4()),
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            queued_at=timezone.now(),
            finished=True,
            result={"library_scan": True},
            finished_at=timezone.now(),
        )
        res = self.run_scan(walk_result=["/p/a.jpg"])
        self.assertIsNone(res["select"].call_args[0][3])


class FollowUpTasksTest(ScanPhotosCharacterizationBase):
    def test_scan_missing_photos_queued_for_default_directory_scan(self):
        res = self.run_scan(walk_result=["/p/a.jpg"], finish_work=True)
        self.assertEqual(len(res["tasks"].find(scan_jobs.scan_missing_photos)), 1)

    def test_scan_missing_photos_skipped_for_custom_directory(self):
        other = os.path.join(self.media_root.name, "other")
        res = self.run_scan(
            walk_result=["/p/a.jpg"], scan_directory=other, finish_work=True
        )
        self.assertEqual(res["tasks"].find(scan_jobs.scan_missing_photos), [])

    def test_scan_missing_photos_skipped_when_scanning_specific_files(self):
        res = self.run_scan(
            walk_result=["/p/a.jpg"], scan_files=["/p/a.jpg"], finish_work=True
        )
        self.assertEqual(res["tasks"].find(scan_jobs.scan_missing_photos), [])

    def test_full_scan_always_queues_scan_missing_photos(self):
        other = os.path.join(self.media_root.name, "other")
        res = self.run_scan(
            walk_result=["/p/a.jpg"],
            scan_directory=other,
            scan_files=["/p/a.jpg"],
            full_scan=True,
            finish_work=True,
        )
        self.assertEqual(len(res["tasks"].find(scan_jobs.scan_missing_photos)), 1)

    def test_repair_job_always_queued(self):
        res = self.run_scan(walk_result=[])
        repair = res["tasks"].find(scan_jobs.repair_ungrouped_file_variants)
        self.assertEqual(len(repair), 1)
        self.assertEqual(repair[0][1][0], self.user)

    def test_feature_flags_off_skip_optional_jobs(self):
        res = self.run_scan(walk_result=["/p/a.jpg"], finish_work=True)
        self.assertEqual(res["tasks"].find(scan_jobs.generate_tags), [])
        self.assertEqual(res["tasks"].find(scan_jobs.add_geolocation), [])
        # Without face detection the embedding job is alone: no chain.
        self.assertIsNone(res["chain"])
        self.assertEqual(
            len(res["tasks"].find(scan_jobs.batch_calculate_clip_embedding)), 1
        )

    def test_feature_flags_on_queue_optional_jobs(self):
        res = self.run_scan(
            walk_result=["/p/a.jpg"],
            full_scan=True,
            finish_work=True,
            flags={
                "FEATURE_SCENE_CLASSIFICATION": True,
                "FEATURE_REVERSE_GEOCODING": True,
                "FEATURE_FACE_DETECTION": True,
            },
        )
        tags = res["tasks"].find(scan_jobs.generate_tags)
        geo = res["tasks"].find(scan_jobs.add_geolocation)
        self.assertEqual(len(tags), 1)
        self.assertEqual(len(geo), 1)
        # (user,), with job_id by name; tags select by need, geolocation
        # takes full_scan.
        self.assertEqual(tags[0][1], (self.user,))
        self.assertNotIn("full_scan", tags[0][2])
        self.assertTrue(geo[0][2]["full_scan"])
        tags_job = LongRunningJob.objects.get(job_id=tags[0][2]["job_id"])
        self.assertEqual(tags_job.job_type, LongRunningJob.JOB_GENERATE_TAGS)
        self.assertIsNone(tags_job.started_at)
        chain_funcs = [entry[0] for entry in res["chain"].appended]
        self.assertEqual(
            chain_funcs,
            [scan_jobs.batch_calculate_clip_embedding, scan_jobs.scan_faces],
        )

    def test_recognition_waits_for_the_missing_models(self):
        res = self.run_scan(
            walk_result=["/p/a.jpg"],
            finish_work=True,
            models_exist=False,
            flags={
                "FEATURE_SCENE_CLASSIFICATION": True,
                "FEATURE_REVERSE_GEOCODING": True,
                "FEATURE_FACE_DETECTION": True,
            },
        )

        self.assertEqual(
            [entry[0] for entry in res["chain"].appended],
            [
                download_models,
                scan_jobs.generate_tags,
                scan_jobs.batch_calculate_clip_embedding,
                scan_jobs.scan_faces,
            ],
        )
        self.assertEqual(len(res["tasks"].find(scan_jobs.generate_tags)), 1)
        self.assertEqual(len(res["tasks"].find(scan_jobs.add_geolocation)), 1)

    def test_recognition_still_runs_after_a_failed_download(self):
        with (
            patch("api.runtime.ml_models.do_all_models_exist", return_value=False),
            override_settings(FEATURE_FACE_DETECTION=True),
        ):
            scan_jobs._queue_followup_jobs(self.user, False, False)

        waiting = QueuedTask.objects.filter(status="waiting")
        self.assertEqual(
            {True}, set(waiting.values_list("continue_on_error", flat=True))
        )
        self.assertGreaterEqual(waiting.count(), 2)

    def test_clip_embedding_job_runs_even_on_empty_scan(self):
        res = self.run_scan(walk_result=[])
        self.assertEqual(
            len(res["tasks"].find(scan_jobs.batch_calculate_clip_embedding)), 1
        )

    # ---- follow-ups wait for the scan's own work ----------------------

    def _followups(self, res):
        return res["tasks"].find(scan_jobs.scan_missing_photos) + res["tasks"].find(
            scan_jobs.repair_ungrouped_file_variants
        )

    def test_followups_are_not_queued_while_scan_work_is_pending(self):
        """Follow-up jobs snapshot their work up front, so they must start
        only after every photo of this scan has been ingested."""
        res = self.run_scan(walk_result=["/p/a.jpg", "/p/b.jpg"])
        self.assertEqual(len(res["tasks"].find(scan_jobs.handle_file_group)), 2)
        self.assertEqual(self._followups(res), [])
        self.assertIsNone(res["chain"])

    def test_followups_are_queued_when_the_last_group_completes(self):
        recorder = TaskRecorder(self.tasks)
        self.run_scan(walk_result=["/p/a.jpg", "/p/b.jpg"])
        with (
            override_settings(
                FEATURE_SCENE_CLASSIFICATION=False,
                FEATURE_REVERSE_GEOCODING=False,
                FEATURE_FACE_DETECTION=False,
            ),
            patch("api.jobs.store.add", recorder),
        ):
            with self.captureOnCommitCallbacks(execute=True):
                self.finish_queued_work(units=1)
            self.assertEqual(recorder.find(scan_jobs.scan_missing_photos), [])
            self.assertEqual(
                recorder.find(scan_jobs.batch_calculate_clip_embedding), []
            )

            with self.captureOnCommitCallbacks(execute=True):
                self.finish_queued_work(units=1)
            self.assertEqual(len(recorder.find(scan_jobs.scan_missing_photos)), 1)
            self.assertEqual(
                len(recorder.find(scan_jobs.repair_ungrouped_file_variants)), 1
            )
            self.assertEqual(
                len(recorder.find(scan_jobs.batch_calculate_clip_embedding)), 1
            )

            # A straggler past the target must not queue them a second time.
            with self.captureOnCommitCallbacks(execute=True):
                update_scan_counter(self.job_id)
            self.assertEqual(len(recorder.find(scan_jobs.scan_missing_photos)), 1)

        self.assertTrue(self.job().finished)
        self.assertNotIn("followups", self.job().result or {})

    def test_cancelled_scan_queues_no_followups(self):
        res = self.run_scan(walk_result=["/p/a.jpg"])
        self.job().cancel()
        with (
            patch("api.jobs.store.add", TaskRecorder(self.tasks)),
            self.captureOnCommitCallbacks(execute=True),
        ):
            self.finish_queued_work(units=1)
        self.assertEqual(self._followups(res), [])

    def test_added_photo_count_is_scoped_to_the_scanning_user(self):
        other_user = create_test_user()
        self.run_scan(walk_result=["/p/a.jpg", "/p/b.jpg"])
        # While the scan runs, this user gains two photos and another user's
        # concurrent scan adds three.
        for _ in range(2):
            create_test_photo(owner=self.user)
        for _ in range(3):
            create_test_photo(owner=other_user)
        self.assertEqual(Photo.objects.count(), 5)

        with (
            patch("api.jobs.store.add", TaskRecorder(self.tasks)),
            self.assertLogs("api.directory_watcher.scan_jobs", level="INFO") as logs,
        ):
            self.finish_queued_work()

        self.assertIn("Added 2 photos", "\n".join(logs.output))


class FailureHandlingTest(ScanPhotosCharacterizationBase):
    def test_walker_exception_fails_the_job_without_raising(self):
        boom = OSError("scan directory exploded")
        self.run_scan(walk_directory_side_effect=boom)
        job = self.job()
        self.assertTrue(job.failed)
        self.assertTrue(job.finished)
        self.assertEqual(job.result["status"], "failed")
        self.assertIn("scan directory exploded", job.result["error"])

    def test_failure_skips_all_follow_up_tasks(self):
        res = self.run_scan(walk_directory_side_effect=RuntimeError("nope"))
        self.assertEqual(res["tasks"].calls, [])
        self.assertIsNone(res["chain"])
        res["backfill"].assert_not_called()

    def test_thumbnail_directories_are_created_before_the_scan(self):
        """Not the small squares' folder: they are no longer made, and its
        presence is what asks for their removal."""
        self.run_scan(walk_result=[])
        for name in ("square_thumbnails", "thumbnails_big"):
            self.assertTrue(os.path.isdir(os.path.join(self.media_root.name, name)))
        self.assertFalse(
            os.path.exists(
                os.path.join(self.media_root.name, "square_thumbnails_small")
            )
        )
