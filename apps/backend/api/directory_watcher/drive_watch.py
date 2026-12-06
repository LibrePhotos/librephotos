import logging
import threading
import time
from collections.abc import Callable, Collection, Container
from datetime import timedelta

from django.conf import settings
from django.db import connection
from django.utils import timezone

from api.directory_watcher.scan_schedule import scan_steps
from api.drf.exceptions import JobAlreadyRunning
from api.jobs.queue import enqueue_chain, enqueue_task
from api.metadata.jobs import write_what_waited_for_the_drive
from api.models import LongRunningJob, User
from api.photos.drive_switch import (
    FoldersChangedError,
    FoundDrive,
    JobsRunningError,
    LibraryPlace,
    SwitchRefusedError,
    certain,
    find_drive,
    learn_drives,
    places_by_drive,
    places_here,
    switch_drive,
)
from api.runtime.drives import (
    DriveIdentity,
    connected_drives,
    drive_identity,
    drive_places,
    silent_drives,
)
from api.runtime.ml_models import missing_models_prerequisites

logger = logging.getLogger(__name__)

POLL_SECONDS = 5.0
RETRY_SECONDS = 60.0
SCAN_PAUSE = timedelta(minutes=5)


class DriveWatch:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._places: tuple[str, ...] | None = None
        self._connected: dict[str, DriveIdentity | None] = {}
        self._silent: list[str] = []
        self._to_scan: set[int] = set()
        self._busy = False
        self._failed = False
        self.watching = False
        self.offers: dict[str, list[FoundDrive]] = {}
        self.switched = ""

    @property
    def waiting(self) -> bool:
        return self._busy or self._failed or bool(self._to_scan or self._silent)

    def look(self) -> None:
        with self._lock:
            places = drive_places()
            changed = self._failed or self._busy or places != self._places
            self._failed = True
            if changed or any(map(drive_identity, self._silent)):
                self._look_at_drives()
                self._places = places
            self._start_scans()
            self._failed = False

    def _look_at_drives(self) -> None:
        drives = connected_drives()
        connected = {
            drive.path: drive_identity(drive.path)
            for drive in drives
            if not drive.remote
        }
        back = dict(connected.items() - self._connected.items())
        self._look_at_libraries(back, {drive.path for drive in drives if drive.remote})
        self._connected = connected

    def _look_at_libraries(self, back: Container[str], remote: Collection[str]) -> None:
        self._busy = False
        self._silent = []
        self.offers = {}
        for old, places in places_by_drive().items():
            if old in remote:
                continue
            here = places_here(places)
            if here:
                learn_drives(here)
                if old in back:
                    self._to_scan.update(place.user.pk for place in here)
                    enqueue_task(write_what_waited_for_the_drive)
            else:
                self._silent = silent_drives()
                self._look_for(old, places)

    def _look_for(self, old: str, places: list[LibraryPlace]) -> None:
        found = find_drive(old, places)
        sure = certain(found)
        if sure is None:
            if found:
                self.offers[old] = found
            return
        try:
            self._switch(old, sure, places)
        except JobsRunningError, FoldersChangedError:
            self._busy = True
        except SwitchRefusedError as refusal:
            logger.info("The photo drive was not switched: %s", refusal)

    def _switch(self, old: str, new: FoundDrive, places: list[LibraryPlace]) -> None:
        switch_drive(old, new, places)
        self.offers.pop(old, None)
        self.switched = new.drive.path
        self._to_scan.update(place.user.pk for place in places)
        enqueue_task(write_what_waited_for_the_drive)

    def accept(self, path: str) -> None:
        with self._lock:
            for old, places in places_by_drive().items():
                if old not in self.offers or places_here(places):
                    continue
                for found in find_drive(old, places):
                    if found.drive.path == path and found in self.offers[old]:
                        self._switch(old, found, places)
                        self._start_scans()
                        return
        raise SwitchRefusedError("the drive with the photos is not there any more")

    def dismiss(self) -> None:
        with self._lock:
            self.offers = {}
            self.switched = ""

    def _start_scans(self) -> None:
        users = User.objects.filter(pk__in=self._to_scan, is_active=True)
        self._to_scan = {user.pk for user in users if not self._scan(user)}

    def _scan(self, user: User) -> bool:
        recent = LongRunningJob.objects.owned_by(user).filter(
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            failed=False,
            finished_at__gte=timezone.now() - SCAN_PAUSE,
        )
        steps, _problem = scan_steps(user, nextcloud=False)
        if steps and not recent.exists():
            try:
                enqueue_chain(
                    user, steps, prerequisites=missing_models_prerequisites(user)
                )
            except JobAlreadyRunning:
                return False
            logger.info("The photo drive is connected again, scanning it")
        return True


drive_watch = DriveWatch()


def run(
    stopped: threading.Event,
    watch: DriveWatch = drive_watch,
    places: Callable[[], tuple[str, ...]] = drive_places,
    now: Callable[[], float] = time.monotonic,
) -> None:
    seen: tuple[str, ...] | None = None
    settled = False
    looked_at = 0.0
    while not stopped.wait(POLL_SECONDS):
        current = places()
        if current != seen:
            seen, settled = current, False
            continue
        if settled and not (watch.waiting and now() - looked_at >= RETRY_SECONDS):
            continue
        settled, looked_at = True, now()
        try:
            watch.look()
        except Exception:
            logger.exception("Could not look for the photo drive")
        finally:
            connection.close()


def start(stopped: threading.Event) -> None:
    if settings.LIBRARY_ON_ANY_DRIVE:
        drive_watch.watching = True
        threading.Thread(
            target=run, args=(stopped,), daemon=True, name="drive-watch"
        ).start()
