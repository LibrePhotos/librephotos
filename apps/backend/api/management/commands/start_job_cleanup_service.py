import logging
from typing import Any

from django.core.management.base import BaseCommand

from api.editing.renditions import LOST_RENDITIONS_FUNC
from api.jobs.cleanup import OLD_STUCK_JOBS_FUNC, STUCK_JOBS_FUNC
from api.jobs.queue import ensure_schedule, remove_schedule
from api.jobs.upload_import import SWEEP_FUNC
from api.metadata.jobs import (
    PENDING_KEYWORDS_FUNC,
    PENDING_RATINGS_FUNC,
    WAITING_WRITES_FUNC,
)
from api.models.task_queue import TaskSchedule
from api.photos.move_sweep import PENDING_MOVES_FUNC
from api.photos.upload_leftovers import LEFTOVERS_SWEEP_FUNC
from api.runtime.ml_models import ABANDONED_SWEEP_FUNC

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = (
        "Start the job cleanup service to mark stuck jobs as failed, remove old "
        "completed jobs and delete expired chunked uploads."
    )

    def handle(self, *args: Any, **kwargs: Any) -> None:
        # Hourly: fail the jobs that made no progress for STUCK_JOB_HOURS and
        # that no live cluster still works on. An install from before 1.5.0
        # has the schedule of the model method, which fails those too.
        if remove_schedule(OLD_STUCK_JOBS_FUNC):
            logger.info("Removed the stuck job cleanup's schedule of 1.4.0")
        if ensure_schedule(STUCK_JOBS_FUNC, schedule_type=TaskSchedule.HOURLY):
            logger.info("Scheduled hourly stuck job cleanup")

        # Schedule daily cleanup of old completed jobs (older than 30 days)
        if ensure_schedule(
            "api.models.long_running_job.LongRunningJob.cleanup_old_jobs",
            schedule_type=TaskSchedule.DAILY,
        ):
            logger.info("Scheduled daily old job cleanup")

        # Schedule daily removal of cancelled and abandoned chunked uploads
        # (older than CHUNKED_UPLOAD_EXPIRATION_DELTA, one day by default)
        if ensure_schedule(
            "chunked_upload.cleanup.delete_expired_uploads",
            schedule_type=TaskSchedule.DAILY,
        ):
            logger.info("Scheduled daily expired upload cleanup")

        # Seal idle upload import jobs and finish lost ones (#2737).
        if ensure_schedule(SWEEP_FUNC, schedule_type=TaskSchedule.MINUTES, minutes=1):
            logger.info("Scheduled the upload import sweeper")

        if ensure_schedule(PENDING_RATINGS_FUNC, schedule_type=TaskSchedule.HOURLY):
            logger.info("Scheduled the hourly write of pending ratings")

        if ensure_schedule(PENDING_KEYWORDS_FUNC, schedule_type=TaskSchedule.HOURLY):
            logger.info("Scheduled the hourly write of pending keywords")

        if ensure_schedule(WAITING_WRITES_FUNC, schedule_type=TaskSchedule.HOURLY):
            logger.info("Scheduled the hourly write of edits that wait for a drive")

        if ensure_schedule(PENDING_MOVES_FUNC, schedule_type=TaskSchedule.HOURLY):
            logger.info("Scheduled the hourly pending move sweep")

        if ensure_schedule(LOST_RENDITIONS_FUNC, schedule_type=TaskSchedule.HOURLY):
            logger.info("Scheduled the hourly lost rendition sweep")

        if ensure_schedule(ABANDONED_SWEEP_FUNC, schedule_type=TaskSchedule.DAILY):
            logger.info("Scheduled the daily sweep of abandoned model downloads")

        if ensure_schedule(LEFTOVERS_SWEEP_FUNC, schedule_type=TaskSchedule.HOURLY):
            logger.info("Scheduled the hourly sweep of upload leftovers")

        logger.info("Job cleanup service started")
