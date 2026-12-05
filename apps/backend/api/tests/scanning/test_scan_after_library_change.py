import os
import shutil
import tempfile
import uuid
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.directory_watcher import file_handlers, scan_photos
from api.directory_watcher.utils import LEFT_LIBRARY_KEY, left_library_notice
from api.jobs.payload import decode_args, decode_kwargs, encode_args, encode_kwargs
from api.models import LongRunningJob, Photo, User
from api.tests.scanning.test_sidecar_association_on_scan import create_unique_png
from api.tests.utils import create_test_user, pieces_added_by


class StoredQueue:
    def __init__(self) -> None:
        self.tasks: list[tuple[object, list[object], dict[str, object]]] = []

    def __call__(self, func, args=(), kwargs=None, placement=None):
        self.tasks.append((func, encode_args(args), encode_kwargs(kwargs or {})))

    def drain(self) -> None:
        while self.tasks:
            func, args, kwargs = self.tasks.pop(0)
            func(*decode_args(args), **decode_kwargs(kwargs))


class ScanAfterLibraryChangeTest(TestCase):
    def setUp(self) -> None:
        self.root = tempfile.mkdtemp(prefix="lp-library-change-")
        self.addCleanup(shutil.rmtree, self.root, True)
        self.old = os.path.join(self.root, "old")
        self.new = os.path.join(self.root, "new")
        self.media_root = os.path.join(self.root, "media")
        for folder in (self.old, self.new, self.media_root):
            os.makedirs(folder)
        self.photo_path = os.path.join(self.old, "img_0.png")
        with open(self.photo_path, "wb") as handle:
            handle.write(create_unique_png(0))
        self.admin = create_test_user(is_admin=True)
        self.user = create_test_user(scan_directory=self.old)
        settings = override_settings(DATA_ROOT=self.root, MEDIA_ROOT=self.media_root)
        settings.enable()
        self.addCleanup(settings.disable)

    @contextmanager
    def scan_environment(self) -> Iterator[StoredQueue]:
        queue = StoredQueue()
        with ExitStack() as stack:
            for target in (
                "api.thumbnails.decoding.thumbnail",
                "api.thumbnails.render.calculate_aspect_ratio",
                "api.thumbnails.render.calculate_dominant_color",
                "api.thumbnails.render.generate_thumbnail",
                "api.directory_watcher.scan_jobs._queue_followup_jobs",
                "api.directory_watcher.scan_jobs.db.connections.close_all",
                "api.directory_watcher.file_handlers.has_embedded_motion_video",
            ):
                stack.enter_context(patch(target, return_value=False))
            for target in (
                "api.metadata.photo_reader.get_metadata",
                "api.metadata.photo_datetime.get_metadata",
            ):
                stack.enter_context(
                    patch(
                        target,
                        side_effect=lambda path, tags, *a, **k: [None] * len(tags),
                    )
                )
            stack.enter_context(patch("api.jobs.store.add", queue))
            stack.enter_context(pieces_added_by(queue))
            yield queue

    def walk(self, queue: StoredQueue, user: User | None = None) -> str:
        job_id = str(uuid.uuid4())
        scan_photos(user or self.user, False, job_id)
        self.assertTrue(queue.tasks, "the scan queued no file group")
        return job_id

    def move_library(self, folder: str, user: User | None = None) -> None:
        client = APIClient()
        client.force_authenticate(user=self.admin)
        answer = client.patch(
            f"/api/manage/user/{(user or self.user).pk}/",
            {"scan_directory": folder},
            format="json",
        )
        self.assertEqual(200, answer.status_code, answer.content)

    def leave_out(self, folder: str) -> None:
        client = APIClient()
        client.force_authenticate(user=self.user)
        answer = client.put(
            "/api/library-folders/excluded/",
            {"excluded_folders": [folder]},
            format="json",
        )
        self.assertEqual(200, answer.status_code, answer.content)

    def photos(self) -> list[Photo]:
        return list(Photo.objects.owned_by(self.user))

    def test_a_group_queued_before_the_library_moved_imports_nothing(self) -> None:
        with self.scan_environment() as queue:
            job_id = self.walk(queue)
            self.move_library(self.new)
            queue.drain()

        self.assertEqual([], self.photos())
        job = LongRunningJob.objects.get(job_id=job_id)
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)
        self.assertEqual(1, job.result[LEFT_LIBRARY_KEY])
        self.assertEqual([left_library_notice(1)], job.result["errors"])

    def test_a_group_queued_before_its_folder_was_left_out_imports_nothing(
        self,
    ) -> None:
        sub = os.path.join(self.old, "private")
        os.makedirs(sub)
        shutil.move(self.photo_path, os.path.join(sub, "img_0.png"))
        with self.scan_environment() as queue:
            self.walk(queue)
            self.leave_out(sub)
            queue.drain()

        self.assertEqual([], self.photos())

    def test_a_library_moved_while_a_group_reads_its_files_imports_nothing(
        self,
    ) -> None:
        real_collect = file_handlers._collect_file_records

        def move_then_collect(user, paths):
            self.move_library(self.new)
            return real_collect(user, paths)

        with self.scan_environment() as queue:
            self.walk(queue)
            with patch.object(
                file_handlers, "_collect_file_records", side_effect=move_then_collect
            ):
                queue.drain()

        self.assertEqual([], self.photos())

    def test_the_next_owner_of_a_refused_folder_imports_its_files(self) -> None:
        real_collect = file_handlers._collect_file_records

        def move_then_collect(user, paths):
            self.move_library(self.new)
            return real_collect(user, paths)

        with self.scan_environment() as queue:
            self.walk(queue)
            with patch.object(
                file_handlers, "_collect_file_records", side_effect=move_then_collect
            ):
                queue.drain()
            heir = create_test_user()
            self.move_library(self.old, heir)
            self.walk(queue, User.objects.get(pk=heir.pk))
            queue.drain()

        self.assertEqual([], self.photos())
        [photo] = Photo.objects.owned_by(heir)
        self.assertEqual(self.photo_path, photo.main_file.path)

    def test_an_unchanged_library_imports_the_group(self) -> None:
        with self.scan_environment() as queue:
            self.walk(queue)
            queue.drain()

        [photo] = self.photos()
        self.assertEqual(self.photo_path, photo.main_file.path)

    def test_a_folder_added_to_the_library_meanwhile_still_imports(self) -> None:
        extra = os.path.join(self.root, "extra")
        os.makedirs(extra)
        with self.scan_environment() as queue:
            self.walk(queue)
            client = APIClient()
            client.force_authenticate(user=self.admin)
            answer = client.post(
                f"/api/manage/user/{self.user.pk}/library-folders/",
                {"path": extra},
                format="json",
            )
            self.assertEqual(201, answer.status_code, answer.content)
            queue.drain()

        [photo] = self.photos()
        self.assertEqual(self.photo_path, photo.main_file.path)
