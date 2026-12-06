from __future__ import annotations

import os
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import timedelta
from unittest import mock

from django.core.management import call_command
from django.db import OperationalError
from django.utils import timezone

from api.editing import files, renditions
from api.editing.recipe import Recipe
from api.jobs import store
from api.jobs.queue import enqueue_task
from api.models import Photo, PhotoEdit, QueuedTask
from api.models.task_queue import TaskSchedule
from api.tests.editing.edited_photo import (
    CROP,
    EXPOSURE,
    HEIGHT,
    WIDTH,
    EditedPhotoSetup,
    EditedPhotoTestCase,
    body,
    read_pixels,
)

REAL_ADD = store.add
RENDER_FUNC = "api.editing.renditions.render_rendition"


class EditRaceTestCase(EditedPhotoTestCase):
    def reloaded(self) -> Photo:
        return Photo.objects.get(pk=self.photo.pk)

    def edit(self) -> PhotoEdit:
        return PhotoEdit.objects.get(pk=self.photo.pk)

    @contextmanager
    def during_first_render(self, action: Callable[[], object]) -> Iterator[None]:
        real = renditions._render_preview
        ran: list[bool] = []

        def render_then_act(
            photo: Photo, path: str, recipe: Recipe
        ) -> renditions._Preview:
            preview = real(photo, path, recipe)
            if not ran:
                ran.append(True)
                action()
            return preview

        with mock.patch.object(renditions, "_render_preview", render_then_act):
            yield


class RenderAgainKeepsANewerSaveTest(EditRaceTestCase):
    def test_a_save_while_render_again_renders_is_kept(self) -> None:
        self.save(CROP)

        with self.during_first_render(lambda: self.save(EXPOSURE)):
            self.assertTrue(renditions.render_again(self.reloaded()))

        edit = self.edit()
        self.assertEqual(edit.settings, EXPOSURE)
        self.assertEqual((edit.version, edit.rendition), (3, "pending"))
        self.assertEqual(self.queued[-1], (self.photo.pk, 3))

    def test_a_save_while_a_rotation_renders_is_turned_not_lost(self) -> None:
        self.save(CROP)

        with self.during_first_render(lambda: self.save(EXPOSURE)):
            self.assertTrue(renditions.rotate_edit(self.reloaded(), -90, False))

        edit = self.edit()
        self.assertEqual(edit.settings["light"], EXPOSURE["light"])
        self.assertNotIn("crop", edit.settings["geometry"])
        self.assertEqual(edit.version, 3)
        self.assertEqual(len(edit.history), 2)
        self.assertEqual(edit.history[-1]["control"], "geometry.orientation")

    def test_an_unrenderable_file_leaves_a_newer_save_alone(self) -> None:
        self.save(CROP)
        real = renditions._render_preview
        failed: list[bool] = []

        def fail_while_the_owner_saves(
            photo: Photo, path: str, recipe: Recipe
        ) -> renditions._Preview:
            if not failed:
                failed.append(True)
                self.save(EXPOSURE)
                raise renditions.RenderError("decoder")
            return real(photo, path, recipe)

        with mock.patch.object(
            renditions, "_render_preview", fail_while_the_owner_saves
        ):
            self.assertTrue(renditions.render_again(self.reloaded()))

        edit = self.edit()
        self.assertEqual(edit.settings, EXPOSURE)
        self.assertEqual((edit.version, edit.rendition), (3, "pending"))

    def test_a_rotation_that_never_gets_the_row_gives_up(self) -> None:
        self.save(CROP)

        with (
            mock.patch.object(renditions, "_store", return_value=None),
            self.assertRaises(renditions.EditMovedOnError),
        ):
            renditions.rotate_edit(self.reloaded(), 90, False)

        self.assertEqual(self.edit().version, 1)


class RotationConflictTest(EditRaceTestCase):
    def test_a_rotation_that_never_gets_the_row_answers_409(self) -> None:
        self.save(CROP)

        with mock.patch.object(renditions, "_store", return_value=None):
            response = self.client.post(
                "/api/photosedit/rotate/",
                {"image_hash": self.photo.image_hash, "angle": 90},
                format="json",
            )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["errors"][0]["code"], "edit_moved_on")
        self.assertEqual(self.edit().version, 1)


class FailedCleanupAfterCommitTest(EditedPhotoSetup):
    def test_a_cleanup_failing_after_the_commit_keeps_the_saved_pictures(
        self,
    ) -> None:
        url = self.url()
        self.assertEqual(
            self.client.put(url, body(CROP), format="json").status_code, 200
        )
        self.assertEqual(self.big_thumbnail().shape, (HEIGHT // 2, WIDTH // 2, 3))

        self.client.raise_request_exception = False
        with mock.patch.object(
            renditions, "_after_store", side_effect=OperationalError("locked")
        ):
            response = self.client.put(url, body(EXPOSURE), format="json")

        self.assertEqual(response.status_code, 200, response.content[:500])
        edit = PhotoEdit.objects.get(pk=self.photo.pk)
        self.assertEqual((edit.version, edit.settings), (2, EXPOSURE))
        preview = read_pixels(files.preview_path(self.photo.image_hash))
        self.assertEqual(preview.shape, (HEIGHT, WIDTH, 3))
        self.assertEqual(self.big_thumbnail().shape, (HEIGHT, WIDTH, 3))


class LateCleanupKeepsNewerFilesTest(EditRaceTestCase):
    def test_an_older_saves_late_cleanup_keeps_the_newer_rendition(self) -> None:
        self.save(CROP)
        self.run_queued()
        with self.captureOnCommitCallbacks(execute=False) as late:
            response = self.client.put(self.url(), body(EXPOSURE), format="json")
        self.assertEqual(response.status_code, 200)
        self.save(CROP)
        self.run_queued()
        rendition = files.rendition_path(self.photo.image_hash)
        self.assertEqual(self.edit().rendition, "ready")
        self.assertTrue(os.path.exists(rendition))

        for callback in late:
            callback()

        self.assertEqual((self.edit().version, self.edit().rendition), (3, "ready"))
        self.assertTrue(os.path.exists(rendition))

    def test_an_older_resets_late_cleanup_keeps_the_newer_preview(self) -> None:
        self.save(CROP)
        with self.captureOnCommitCallbacks(execute=False) as late:
            response = self.client.delete(self.url())
        self.assertEqual(response.status_code, 204)
        self.save(EXPOSURE)
        preview = files.preview_path(self.photo.image_hash)
        self.assertTrue(os.path.exists(preview))

        for callback in late:
            callback()

        self.assertTrue(os.path.exists(preview))

    def test_the_cleanup_of_the_current_save_still_removes_the_old_files(
        self,
    ) -> None:
        self.save(CROP)
        self.run_queued()
        rendition = files.rendition_path(self.photo.image_hash)
        self.assertTrue(os.path.exists(rendition))

        self.delete_edit()

        self.assertFalse(os.path.exists(rendition))
        self.assertFalse(os.path.exists(files.preview_path(self.photo.image_hash)))


class RenderQueuedWithTheSaveTest(EditRaceTestCase):
    def test_a_save_whose_commit_callbacks_never_run_still_queues_its_render(
        self,
    ) -> None:
        with (
            mock.patch.object(store, "add", REAL_ADD),
            self.captureOnCommitCallbacks(execute=False),
        ):
            response = self.client.put(self.url(), body(CROP), format="json")
        self.assertEqual(response.status_code, 200)

        tasks = QueuedTask.objects.filter(func=RENDER_FUNC)
        self.assertEqual(tasks.count(), 1)
        self.assertEqual(
            tasks.get().dedupe_key, renditions.rendition_key(self.photo.pk, 1)
        )


class LostRenditionSweepTest(EditRaceTestCase):
    def age(self, hours: int = 2) -> None:
        PhotoEdit.objects.filter(pk=self.photo.pk).update(
            updated_at=timezone.now() - timedelta(hours=hours)
        )

    def test_a_pending_rendition_without_a_task_fails_after_the_lease(self) -> None:
        self.save(CROP)
        self.age()

        self.assertEqual(renditions.fail_lost_renditions(), 1)

        self.assertEqual((self.edit().version, self.edit().rendition), (1, "failed"))

    def test_a_fresh_pending_rendition_is_left_alone(self) -> None:
        self.save(CROP)

        self.assertEqual(renditions.fail_lost_renditions(), 0)

        self.assertEqual(self.edit().rendition, "pending")

    def test_a_rendition_whose_task_is_open_is_left_alone(self) -> None:
        with mock.patch.object(store, "add", REAL_ADD):
            self.save(CROP)
        self.age()

        self.assertEqual(renditions.fail_lost_renditions(), 0)

        self.assertEqual(self.edit().rendition, "pending")

    def test_a_render_task_queued_before_the_keys_holds_the_sweep(self) -> None:
        self.save(CROP)
        self.age()
        with mock.patch.object(store, "add", REAL_ADD):
            enqueue_task(renditions.render_rendition, self.photo.pk, 1)

        self.assertEqual(renditions.fail_lost_renditions(), 0)

        self.assertEqual(self.edit().rendition, "pending")

    def test_the_job_cleanup_service_runs_the_sweep_hourly(self) -> None:
        call_command("start_job_cleanup_service")
        call_command("start_job_cleanup_service")

        schedule = TaskSchedule.objects.get(func=renditions.LOST_RENDITIONS_FUNC)
        self.assertEqual(schedule.schedule_type, TaskSchedule.HOURLY)
