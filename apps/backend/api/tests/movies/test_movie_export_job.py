from __future__ import annotations

import os
from typing import Any
from unittest import mock

from api.jobs.worker import LeaseLostError
from api.models import LongRunningJob, Movie, Photo
from api.movies import exports, files
from api.movies.processes import RenderError
from api.photos.upload_copies import UPLOAD_DEVICE
from api.tests.movies.fixtures import MovieTestCase, probe


class MovieExportJobTest(MovieTestCase):
    def setUp(self) -> None:
        super().setUp()
        patcher = mock.patch("api.movies.exports.enqueue_task")
        self.import_task = patcher.start()
        self.addCleanup(patcher.stop)

    def start(self, photos: list[Photo] | None = None) -> tuple[Movie, LongRunningJob]:
        created = self.create(photos or [self.red, self.still])
        response = self.client.post(
            f"/api/movies/{created['id']}/export/",
            {"base_version": created["version"]},
            format="multipart",
        )
        self.assertEqual(response.status_code, 202, response.content)
        movie = Movie.objects.get(pk=created["id"])
        return movie, LongRunningJob.objects.get(job_id=movie.export_job_id)

    def run_export(self, movie: Movie) -> None:
        exports.export_movie(
            str(movie.pk), movie.export_version or 0, movie.export_job_id
        )

    def reset(self, job: LongRunningJob) -> None:
        LongRunningJob.objects.filter(pk=job.pk).update(
            finished=False, failed=False, started_at=None, finished_at=None
        )

    def library_videos(self) -> list[str]:
        folder = os.path.join(self.library, "uploads", UPLOAD_DEVICE)
        return sorted(os.listdir(folder)) if os.path.isdir(folder) else []

    def state(self, movie: Movie) -> dict[str, Any]:
        detail: dict[str, Any] = self.client.get(f"/api/movies/{movie.pk}/").json()
        return dict(detail["export"])

    def test_an_export_renders_and_imports_the_movie(self):
        movie, job = self.start()
        self.run_export(movie)
        movie.refresh_from_db()
        job.refresh_from_db()
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)
        self.assertIsNotNone(movie.export_photo)
        self.assertEqual(self.library_videos(), ["Summer.mp4"])
        info = probe(movie.export_path)
        video = next(s for s in info["streams"] if s["codec_type"] == "video")
        self.assertEqual(int(video["nb_frames"]), 150)
        self.assertEqual(info["format"]["tags"]["creation_time"][:4], "2026")
        self.import_task.assert_called_once()
        self.assertFalse(os.path.exists(files.export_dir(movie.pk, job.job_id)))
        state = self.state(movie)
        self.assertEqual(state["state"], "done")
        self.assertEqual(state["photo_id"], str(movie.export_photo_id))
        self.assertEqual(state["image_hash"], movie.export_photo.image_hash)
        self.assertEqual(state["progress"], 100)

    def test_a_retry_after_the_import_does_not_import_twice(self):
        movie, job = self.start()
        self.run_export(movie)
        photos = Photo.objects.count()
        self.reset(job)
        movie.refresh_from_db()
        with mock.patch("api.movies.exports.render") as render:
            self.run_export(movie)
        render.assert_not_called()
        self.assertEqual(Photo.objects.count(), photos)
        self.assertEqual(self.library_videos(), ["Summer.mp4"])
        job.refresh_from_db()
        self.assertTrue(job.finished)

    def test_a_retry_after_the_render_reuses_the_file(self):
        movie, job = self.start()
        with (
            mock.patch(
                "api.movies.exports._import", side_effect=LeaseLostError("lost")
            ),
            self.assertRaises(LeaseLostError),
        ):
            self.run_export(movie)
        rendered = os.path.join(files.export_dir(movie.pk, job.job_id), "movie.mp4")
        self.assertTrue(os.path.isfile(rendered))
        self.reset(job)
        with mock.patch("api.movies.exports.render") as render:
            self.run_export(movie)
        render.assert_not_called()
        self.assertEqual(self.library_videos(), ["Summer.mp4"])
        self.assertEqual(self.state(movie)["state"], "done")

    def test_a_cancelled_export_does_nothing(self):
        movie, job = self.start()
        self.client.delete(f"/api/movies/{movie.pk}/export/")
        with mock.patch("api.movies.exports.render") as render:
            self.run_export(movie)
        render.assert_not_called()
        self.assertEqual(self.state(movie)["state"], "cancelled")
        self.assertEqual(self.library_videos(), [])

    def test_a_cancel_during_the_render_imports_nothing(self):
        movie, job = self.start()

        def cancel_then_render(*args: Any, **kwargs: Any) -> None:
            LongRunningJob.objects.get(pk=job.pk).cancel()
            job_settings = args[1]
            job_settings.check()

        with mock.patch("api.movies.exports.render", side_effect=cancel_then_render):
            self.run_export(movie)
        self.assertEqual(self.library_videos(), [])
        self.assertFalse(os.path.exists(files.export_dir(movie.pk, job.job_id)))
        self.assertEqual(self.state(movie)["state"], "cancelled")

    def test_a_cancel_after_the_render_imports_nothing(self):
        movie, job = self.start()
        real_render = exports._render

        def render_then_cancel(*args: Any) -> str:
            rendered = real_render(*args)
            LongRunningJob.objects.filter(pk=job.pk).update(cancelled=True)
            return rendered

        with mock.patch("api.movies.exports._render", side_effect=render_then_cancel):
            self.run_export(movie)
        self.assertEqual(self.library_videos(), [])
        movie.refresh_from_db()
        self.assertIsNone(movie.export_photo)

    def test_a_clip_gone_before_the_render_fails_the_export(self):
        movie, job = self.start()
        os.remove(self.red.main_file.path)
        self.run_export(movie)
        job.refresh_from_db()
        self.assertTrue(job.failed)
        state = self.state(movie)
        self.assertEqual(state["state"], "failed")
        self.assertIn("not in the library", state["error"])
        self.assertFalse(os.path.exists(files.export_dir(movie.pk, job.job_id)))

    def test_a_movie_deleted_while_queued_cancels_its_job(self):
        movie, job = self.start()
        self.client.delete(f"/api/movies/{movie.pk}/")
        exports.export_movie(str(movie.pk), 1, job.job_id)
        job.refresh_from_db()
        self.assertTrue(job.cancelled)
        self.assertEqual(self.library_videos(), [])

    def test_a_new_version_can_be_exported_after_the_last(self):
        movie, job = self.start()
        self.run_export(movie)
        response = self.client.post(
            f"/api/movies/{movie.pk}/export/", {"base_version": 1}, format="multipart"
        )
        self.assertEqual(response.status_code, 202)
        self.assertNotEqual(response.json()["job_id"], job.job_id)
        self.assertEqual(response.json()["state"], "queued")

    def test_a_cancel_after_the_import_still_shows_the_movie(self):
        movie, job = self.start()
        real_import = exports._import

        def import_then_cancel(*args: Any) -> Any:
            photo = real_import(*args)
            LongRunningJob.objects.get(pk=job.pk).cancel()
            return photo

        with mock.patch("api.movies.exports._import", side_effect=import_then_cancel):
            self.run_export(movie)
        self.assertEqual(self.library_videos(), ["Summer.mp4"])
        state = self.state(movie)
        self.assertEqual(state["state"], "done")
        self.assertIsNotNone(state["photo_id"])
        self.assertEqual(
            self.client.delete(f"/api/movies/{movie.pk}/export/").status_code, 204
        )
        self.assertEqual(self.state(movie)["state"], "done")

    def test_a_task_of_a_cancelled_export_removes_its_files(self):
        movie, job = self.start()
        with (
            mock.patch(
                "api.movies.exports._import", side_effect=LeaseLostError("lost")
            ),
            self.assertRaises(LeaseLostError),
        ):
            self.run_export(movie)
        self.reset(job)
        LongRunningJob.objects.get(pk=job.pk).cancel()
        self.run_export(movie)
        self.assertFalse(os.path.exists(files.export_dir(movie.pk, job.job_id)))
        self.assertEqual(self.library_videos(), [])

    def test_a_failed_render_tells_the_person_in_one_plain_sentence(self):
        movie, job = self.start()
        failure = RenderError("ffmpeg (encoder) exited with 1: x264 [error]: malloc")
        with mock.patch("api.movies.exports.render", side_effect=failure):
            self.run_export(movie)
        job.refresh_from_db()
        self.assertTrue(job.failed)
        self.assertEqual(self.state(movie)["error"], exports.RENDER_FAILED)

    def test_a_job_failed_elsewhere_shows_no_technical_error(self):
        movie, job = self.start()
        LongRunningJob.objects.get(pk=job.pk).fail(error=OSError("[Errno 5] I/O"))
        self.assertEqual(self.state(movie)["error"], "The export failed.")
