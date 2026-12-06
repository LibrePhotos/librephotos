import os
import shutil
import tempfile
import time
from unittest.mock import patch

from constance.test import override_config
from django.test import override_settings
from django.utils import timezone
from PIL import Image

from api.directory_watcher import library_check, scan_jobs
from api.models import LibraryLook, LongRunningJob, Photo, QueuedTask
from api.photos.paths import library_roots
from api.tests.metadata.exiftool_harness import RealExifToolTestCase
from api.tests.queue_recorder import run_queued
from api.tests.utils import create_test_job, create_test_user

JPEG_TIME = 1_700_000_000


def write_picture(path, color="red", size=(64, 48)):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.effect_noise(size, sum(color.encode())).convert("RGB").save(path, "JPEG")
    return path


class WatchedLibraryCase(RealExifToolTestCase):
    def setUp(self):
        super().setUp()
        self.root = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.library = os.path.join(self.root, "library")
        os.makedirs(self.library)
        self.user = create_test_user(scan_directory=self.library)
        for patcher in (
            override_settings(MEDIA_ROOT=os.path.join(self.root, "media")),
            override_config(LIBRARY_WATCH=True),
            patch.object(scan_jobs, "_queue_followup_jobs"),
            patch.object(scan_jobs.db.connections, "close_all"),
            patch.object(
                library_check, "missing_models_prerequisites", return_value=[]
            ),
            patch.object(library_check, "QUIET_SECONDS", 0.0),
        ):
            patcher.enable() if hasattr(patcher, "enable") else patcher.start()
            self.addCleanup(
                patcher.disable if hasattr(patcher, "disable") else patcher.stop
            )

    def path(self, *parts):
        return os.path.join(self.library, *parts)

    def picture(self, *parts, color="red"):
        return write_picture(self.path(*parts), color)

    def let_time_pass(self):
        QueuedTask.objects.filter(run_after__gt=timezone.now()).update(
            run_after=timezone.now()
        )

    def check(self, folders=(), trees=(), rounds=6):
        trees = trees or ([] if folders else library_roots(self.user))
        library_check.request_check(self.user, library_check.Places(folders, trees))
        self.work(rounds)

    def work(self, rounds=6):
        for _ in range(rounds):
            self.let_time_pass()
            if not run_queued():
                return

    def known_files(self):
        paths = Photo.objects.owned_by(self.user).values_list("files__path", flat=True)
        return sorted(path for path in paths if path)

    def scans(self):
        return LongRunningJob.objects.owned_by(self.user).filter(
            job_type=LongRunningJob.JOB_SCAN_PHOTOS
        )

    def look(self):
        return LibraryLook.objects.get_owned(self.user)

    def scanned_before(self):
        self.check()
        return create_test_job(
            started_by=self.user,
            started_at=timezone.now(),
            finished=True,
            finished_at=timezone.now(),
            result={LongRunningJob.LIBRARY_SCAN: True},
        )

    def touch_later(self, path):
        later = time.time() + 5
        os.utime(path, (later, later))
