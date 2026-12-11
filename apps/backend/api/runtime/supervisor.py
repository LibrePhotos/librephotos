import logging
import os
import socket
import subprocess
import sys
import time
import uuid
from collections.abc import Collection, Iterable, Iterator
from dataclasses import dataclass
from enum import Enum, StrEnum
from typing import TYPE_CHECKING, Any

import requests
from django.conf import settings
from django.db import DatabaseError

from api.runtime import sidecars
from api.runtime.features import (
    Feature,
    env_flag_name,
    feature_enabled,
    feature_locked,
    site_setting_key,
)
from api.runtime.ports import bind_error, port_owner
from api.runtime.replicas import REPLICA_FLAG, replica_arguments, replica_port
from api.runtime.sidecars import SERVICES, port_variable, sidecar_url
from librephotos.logging_bootstrap import DEFAULT_LOG_LEVEL
from librephotos.standalone import named_executable, standalone_executable

if TYPE_CHECKING:
    import psutil

logger = logging.getLogger(__name__)

# apps/backend, three levels above api/runtime/supervisor.py: where
# _service_script's relative paths and the service package live.
BACKEND_ROOT = os.path.dirname(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
)

HTTP_OK = 200

# The feature each service serves; None means core scan/search, always on.
# The tags service runs OpenCLIP, which also makes the semantic-search
# embeddings and query embeddings, so it is core: SCENE_CLASSIFICATION only
# decides whether photos get tags (api.search.semantic).
SERVICE_FEATURES: dict[str, Feature | None] = {
    "image_similarity": None,
    "thumbnail": None,
    "face_recognition": "FACE_DETECTION",
    "image_captioning": "IMAGE_CAPTIONING",
    "exif": None,
    "tags": None,
    "ocr": None,
    "nature": "NATURE_PACK",
}

# The environment variable that can lock each service's feature off, which the
# admin Services page shows.
SERVICE_FEATURE_FLAGS = {
    service: None if feature is None else env_flag_name(feature)
    for service, feature in SERVICE_FEATURES.items()
}


def _ocr_model_selected() -> bool:
    """Whether an admin has picked an OCR model in the site settings.

    OCR's switch is a site setting rather than an environment variable, and it
    ships with nothing selected, so the sidecar would otherwise be started on
    every deployment for a feature none of them has turned on. Reusing
    ml_models' notion of "not selected" keeps this gate, the model download and
    the OCR jobs from ever disagreeing about what the value means.

    A configuration the process cannot read counts as selected: the flags fail
    open for the same reason, and a database that is not up yet must not be able
    to take a service away.
    """
    try:
        from constance import config as site_config

        from api.runtime.ml_models import _is_model_not_selected

        return not _is_model_not_selected(site_config.OCR_MODEL)
    except DatabaseError:
        return True


def _captioning_model_selected() -> bool:
    """Whether a captioning model other than "None" is picked (#2218).

    With "None" the captioner is not downloaded, so a sidecar started anyway
    would have nothing to load. Fails open on an unreadable configuration,
    like _ocr_model_selected.
    """
    try:
        from api.runtime.ml_models import captioning_model_selected

        return captioning_model_selected()
    except DatabaseError:
        return True


def _nature_model_on_disk() -> bool:
    try:
        from api.runtime.ml_models import nature_model_exists

        return nature_model_exists()
    except DatabaseError:
        return True


# Services that also need a site setting to say yes: a model picked for them.
# The per-minute watchdog re-reads these, so selecting an OCR or captioning
# model starts the sidecar without a restart.
SERVICE_SITE_GATES = {
    "ocr": _ocr_model_selected,
    "image_captioning": _captioning_model_selected,
    "nature": _nature_model_on_disk,
}

SERVICE_GATE_REASONS = {
    "nature": "its model is not downloaded yet",
}


def is_service_enabled(service: str) -> bool:
    """Whether this deployment's configuration calls for the service to run.

    The feature's switch is the environment flag and then the site setting
    (api.runtime.features); the per-minute watchdog re-reads it, so turning a
    feature off or on in the site settings stops or starts its sidecar without
    a restart.
    """
    gate = SERVICE_SITE_GATES.get(service)
    if gate is not None and not gate():
        return False

    feature = SERVICE_FEATURES.get(service)
    return feature is None or feature_enabled(feature)


def disabled_reason(service: str) -> str:
    """Why is_service_enabled turned the service down, for a log or an error.

    It names the switch to change: the environment variable when the server
    configuration locked the feature off, else the site setting.
    """
    feature = SERVICE_FEATURES.get(service)
    if feature is not None and feature_locked(feature):
        return f"{env_flag_name(feature)} is disabled in the server environment"
    if feature is not None and not feature_enabled(feature):
        return f"{site_setting_key(feature)} is turned off in the site settings"
    return SERVICE_GATE_REASONS.get(
        service, "no model is selected for it in the site settings"
    )


# The Popen handle of every sidecar this process started. The watchdog runs
# in whichever django-q worker picks up the schedule, and a child that is
# killed stays a zombie until its parent waits for it.
_processes: dict[str, subprocess.Popen[bytes]] = {}

# A sidecar with a model loaded and no request for this long is asked to
# unload it: the memory goes back without losing the process.
IDLE_UNLOAD_SECONDS = 120

# How long a sidecar has to exit after SIGTERM before it is killed.
STOP_GRACE_SECONDS = 5

# How long a sidecar that was just started has to answer its health check as
# itself before start_services stops waiting for it (#2324). Loading the
# Python modules of an ML sidecar takes a few seconds on a slow disk.
START_TIMEOUT_SECONDS = 20.0
START_POLL_SECONDS = 0.25

# The address the backend calls the sidecars on (api.runtime.sidecars), so the
# one whose port matters.
LOOPBACK = "127.0.0.1"

# Why each sidecar this process last tried to start did not come up, for the
# Start button's error message.
_start_errors: dict[str, str] = {}

# Errors already logged, so the per-minute watchdog does not repeat a port
# conflict every minute; it is the same until the other program goes away.
_logged_errors: set[str] = set()


class SidecarStatus(StrEnum):
    """What the watchdog finds a sidecar doing; WATCHDOG_ACTIONS says what then."""

    # Its feature is off and no process runs it.
    OFF = "off"
    # Its feature was turned off while it ran.
    OFF_BUT_RUNNING = "off_but_running"
    # Enabled, but nothing answers and no process runs it.
    DOWN = "down"
    # Answers its health check as itself.
    UP = "up"
    # Too slow for the quick probe, but answered the patient one.
    BUSY = "busy"
    # Its process runs, but it answers no probe within a client's longest wait.
    HUNG = "hung"
    # Another program answers on its port.
    FOREIGN = "foreign"


class WatchdogAction(StrEnum):
    NOTHING = "nothing"
    STOP = "stop"
    RESTART = "restart"
    UNLOAD_IDLE = "unload_idle"


WATCHDOG_ACTIONS: dict[SidecarStatus, WatchdogAction] = {
    SidecarStatus.OFF: WatchdogAction.NOTHING,
    SidecarStatus.OFF_BUT_RUNNING: WatchdogAction.STOP,
    SidecarStatus.DOWN: WatchdogAction.RESTART,
    SidecarStatus.UP: WatchdogAction.UNLOAD_IDLE,
    SidecarStatus.BUSY: WatchdogAction.NOTHING,
    SidecarStatus.HUNG: WatchdogAction.RESTART,
    # The start that follows names the program holding the port.
    SidecarStatus.FOREIGN: WatchdogAction.RESTART,
}


@dataclass(frozen=True)
class SidecarCheck:
    status: SidecarStatus
    # The /health body of a sidecar that answered.
    health: dict[str, Any] | None = None


class Probe(Enum):
    ANSWERED = "answered"
    FOREIGN = "foreign"
    SILENT = "silent"


# How long one watchdog run may hold a sidecar: longer than its patient
# probe (PATIENT_HEALTH_CHECK), a stop (twice STOP_GRACE_SECONDS) and a start
# (START_TIMEOUT_SECONDS) together.
WATCH_LEASE_SECONDS = 300.0


def check_services() -> None:
    """The per-minute watchdog: check every sidecar and act on what it finds.

    A run that waits on a busy sidecar's patient probe outlasts the minute,
    so the next one starts in another worker meanwhile. Each sidecar is
    checked under a lease (SidecarWatchLease): the second run passes over a
    sidecar the first one still checks instead of probing or restarting it
    as well.
    """
    _reap_exited()
    holder = uuid.uuid4().hex
    for service in SERVICES.keys():
        if not _take_watch(service, holder):
            logger.debug("Service %s is being checked by another watchdog run", service)
            continue
        try:
            _act_on(service, check_service(service))
        finally:
            _give_back_watch(service, holder)


def watch_key(service: str) -> str:
    return f"{socket.gethostname()}:{service}"[-64:]


def _take_watch(service: str, holder: str) -> bool:
    from api.models.sidecar_watch_lease import SidecarWatchLease

    try:
        return SidecarWatchLease.objects.take(
            watch_key(service), holder, WATCH_LEASE_SECONDS
        )
    except DatabaseError as e:
        # A database that is down must not stop the watchdog: the sidecars
        # matter most when the rest is struggling.
        logger.warning("Watching %s without a lease: %s", service, e)
        return True


def _give_back_watch(service: str, holder: str) -> None:
    from api.models.sidecar_watch_lease import SidecarWatchLease

    try:
        SidecarWatchLease.objects.give_back(watch_key(service), holder)
    except DatabaseError as e:
        logger.warning("Could not give back the watch of %s: %s", service, e)


def check_service(service: str) -> SidecarCheck:
    """What the sidecar is doing, for the watchdog to act on.

    Decided from this check alone: the watchdog runs in whichever worker
    picks up the schedule, so nothing is remembered between two checks.
    """
    if not is_service_enabled(service):
        # A process check, not a probe: nothing should be listening.
        if _service_process_running(service):
            return SidecarCheck(SidecarStatus.OFF_BUT_RUNNING)
        return SidecarCheck(SidecarStatus.OFF)
    from api.runtime.http_timeouts import HEALTH_CHECK

    probe, health = _probe(service, HEALTH_CHECK)
    if probe is Probe.ANSWERED:
        return SidecarCheck(SidecarStatus.UP, health)
    if probe is Probe.FOREIGN:
        return SidecarCheck(SidecarStatus.FOREIGN)
    return _check_silent(service)


def _check_silent(service: str) -> SidecarCheck:
    """An enabled sidecar that missed the quick probe: down, busy or hung."""
    if not _service_process_running(service):
        return SidecarCheck(SidecarStatus.DOWN)
    from api.runtime.http_timeouts import PATIENT_HEALTH_CHECK

    # A sidecar works on one request at a time and answers /health between
    # them, so one busy with a long batch misses the quick probe. Within a
    # client's longest wait it answers, unless it hangs.
    probe, health = _probe(service, PATIENT_HEALTH_CHECK)
    if probe is Probe.ANSWERED:
        return SidecarCheck(SidecarStatus.BUSY, health)
    return SidecarCheck(SidecarStatus.HUNG)


def _act_on(service: str, check: SidecarCheck) -> None:
    action = WATCHDOG_ACTIONS[check.status]
    if action is WatchdogAction.STOP:
        logger.info("Stopping %s: %s", service, disabled_reason(service))
        stop_service(service)
    elif action is WatchdogAction.RESTART:
        stop_service(service)
        logger.info("Restarting %s (%s)", service, check.status)
        start_service(service)
    elif action is WatchdogAction.UNLOAD_IDLE:
        unload_idle_model(service, check.health or {})


def _probe(
    service: str, timeout: tuple[float, float]
) -> tuple[Probe, dict[str, Any] | None]:
    """Ask the sidecar's /health; raises ValueError for a name not in SERVICES."""
    try:
        response = requests.get(sidecar_url(service, "/health"), timeout=timeout)
    except requests.RequestException:
        return Probe.SILENT, None
    body = (
        _sidecar_health(response, service) if response.status_code == HTTP_OK else None
    )
    if body is None:
        # Another program on the port that happens to answer /health:
        # healthy for it, useless for us (#2324).
        _log_error_once(
            "Port %s answers but is not LibrePhotos' %s service%s",
            SERVICES[service],
            service,
            _owner_suffix(SERVICES[service]),
        )
        return Probe.FOREIGN, None
    return Probe.ANSWERED, body


def is_healthy(service: str) -> bool:
    """Whether the sidecar answers its health check, or runs but is busy.

    The quick probe only, for the Services page: a running process that does
    not answer counts as busy here. The watchdog tells busy from hung with
    check_service. An idle sidecar is healthy: its memory is reclaimed by
    unload_idle_model, not by a restart.
    """
    from api.runtime.http_timeouts import HEALTH_CHECK

    try:
        probe, _ = _probe(service, HEALTH_CHECK)
    except ValueError as e:
        # sidecar_url: a name that is not in SERVICES.
        logger.exception("Error checking health of %s: %s", service, str(e))
        return False
    if probe is not Probe.SILENT:
        return probe is Probe.ANSWERED
    if _service_process_running(service):
        logger.info(
            "Service %s did not answer its health check but is running", service
        )
        return True
    logger.warning("Service %s is not running", service)
    return False


def _sidecar_health(
    response: requests.Response, service: str, replica: int = 0
) -> dict[str, Any] | None:
    """The /health body when it comes from the sidecar named *service*, else None.

    Every sidecar names itself in the ``service`` field (service._common).
    """
    try:
        body = response.json()
    except ValueError:
        return None
    if (
        isinstance(body, dict)
        and body.get("service") == service
        and body.get("replica", 0) == replica
    ):
        return body
    return None


def _answers_as_itself(service: str) -> bool:
    """Whether the sidecar answers its health check right now, as itself.

    Stricter than is_healthy, which also counts a running process that does
    not answer (busy): this one is for a sidecar that was just started.
    """
    from api.runtime.http_timeouts import HEALTH_CHECK

    try:
        response = requests.get(sidecar_url(service, "/health"), timeout=HEALTH_CHECK)
    except requests.RequestException:
        return False
    return (
        response.status_code == HTTP_OK
        and _sidecar_health(response, service) is not None
    )


def _log_error_once(message: str, *args: object) -> None:
    key = message % args
    if key in _logged_errors:
        logger.debug(message, *args)
        return
    _logged_errors.add(key)
    logger.error(message, *args)


def _owner_suffix(port: int) -> str:
    owner = port_owner(port)
    if owner is None:
        return ""
    return f" ({owner.name or 'unknown program'}, process ID {owner.pid})"


def _is_sidecar_process(pid: int, service: str) -> bool:
    import psutil

    try:
        return _is_service_process(psutil.Process(pid).cmdline(), service)
    except psutil.Error:
        return False


def port_conflict(service: str) -> str | None:
    """Why the sidecar cannot listen on its port: another program holds it.

    None when the port is free, or held by this sidecar itself (running, or
    busy and not answering). The text says which program, when the OS tells.
    """
    port = SERVICES[service]
    if bind_error(LOOPBACK, port) is None:
        return None
    owner = port_owner(port)
    if owner is None:
        # The OS does not say who (macOS without root): the sidecar's own
        # process, or its answer, still tell it apart from a stranger.
        if _service_process_running(service) or _answers_as_itself(service):
            return None
        return f"port {port} is used by another program"
    if _is_sidecar_process(owner.pid, service):
        return None
    name = owner.name or "another program"
    return f"port {port} is used by {name} (process ID {owner.pid})"


def start_error(service: str) -> str | None:
    """Why the last start of *service* in this process failed, if it did."""
    return _start_errors.get(service)


def unload_idle_model(service: str, health: dict[str, Any]) -> bool:
    """Ask a sidecar idle for IDLE_UNLOAD_SECONDS to unload its model.

    ``health`` is the /health answer check_service just got; a sidecar that
    holds no model reports ``model_loaded`` as None and is never asked.
    """
    last_request_time = health.get("last_request_time")
    if health.get("model_loaded") is not True or last_request_time is None:
        return False
    if health.get("busy"):
        return False
    idle = time.time() - last_request_time
    if idle < IDLE_UNLOAD_SECONDS:
        return False

    from api.runtime.http_timeouts import UNLOAD_MODEL

    try:
        sidecars.get_replica(service, 0, "/unload-model", timeout=UNLOAD_MODEL)

    except requests.RequestException as e:
        logger.warning("Service %s could not unload its model: %s", service, e)
        return False
    logger.info("Service %s idle for %.0f s: unloaded its model", service, idle)
    return True


def _reap_exited() -> None:
    """Collect the exit status of sidecars this process started that ended."""
    for service, process in list(_processes.items()):
        returncode = process.poll()
        if returncode is not None:
            del _processes[service]
            logger.info(
                "Service '%s' (PID %s) exited: %s", service, process.pid, returncode
            )


SIDECAR_NAME_PARTS = ("python", "librephotos")


def _may_run_a_sidecar(name: str | None) -> bool:
    lowered = (name or "").lower()
    if any(part in lowered for part in SIDECAR_NAME_PARTS):
        return True
    own = standalone_executable()
    return own is not None and lowered == os.path.basename(own).lower()


def _sidecar_command_lines() -> Iterator[tuple[psutil.Process, list[str]]]:
    import psutil

    for process in psutil.process_iter(["pid", "name"]):
        if process.info["pid"] == os.getpid():
            continue
        if not _may_run_a_sidecar(process.info["name"]):
            continue
        try:
            cmdline = process.cmdline()
        except psutil.Error:
            continue
        if cmdline:
            yield process, cmdline


def sidecar_processes() -> dict[str, dict[int, list[psutil.Process]]]:
    found: dict[str, dict[int, list[psutil.Process]]] = {}
    for process, cmdline in _sidecar_command_lines():
        for service in SERVICES:
            index = replica_of(cmdline, service)
            if index is not None:
                found.setdefault(service, {}).setdefault(index, []).append(process)
                break
    return found


def _service_process_running(service: str) -> bool:
    return 0 in replica_processes(service)


def _service_environment() -> dict[str, str]:
    """Environment for the spawned service processes.

    They never load Django, so they configure their logging from BASE_LOGS and
    LOG_LEVEL (see librephotos.logging_bootstrap) and find their models under
    BASE_DATA/protected_media/data_models, the same root api.runtime.ml_models downloads
    them to. Popen without ``env`` would pass on only the ambient environment,
    which does not carry a location set through a settings override rather
    than an environment variable.

    Their stdout is deliberately left alone. Handing a child an fd on the log
    file would pin it to that inode, so after the first rotation it would keep
    writing to the rotated-away file and the space would never be reclaimed.

    A script has only its own directory on sys.path, so PYTHONPATH leads with
    the backend root: the ML sidecars share service.onnx_session.
    """
    pythonpath = [BACKEND_ROOT]
    if os.environ.get("PYTHONPATH"):
        pythonpath.append(os.environ["PYTHONPATH"])
    return {
        # numpy's OpenBLAS starts a thread per core in every process that
        # imports it and reserves a buffer for each: ~350 MB of committed
        # memory per sidecar on a 12-thread machine. The sidecars do their
        # heavy maths in ONNX Runtime, which has its own threads, and use
        # numpy only for pre- and post-processing. Unless set already.
        "OPENBLAS_NUM_THREADS": "1",
        # The Vulkan loader skips Mesa's software driver (lavapipe, which the
        # image ships with the Intel and AMD drivers). In a container without
        # the GPU's own driver, WebGPU ran every model on it with no error,
        # about 20 times slower than ONNX Runtime's CPU provider (#2445);
        # without it the session fails and service.onnx_session falls back to
        # the CPU provider. Unless set already.
        "VK_LOADER_DRIVERS_DISABLE": "*lvp*",
        # ONNX Runtime 1.29+ sends usage telemetry to Microsoft by default
        # (model and graph names and hashes, hardware, a persistent device id)
        # unless this is set before it loads. Three sidecars import it before
        # any code of ours runs, so it has to come from here. Set it to 0 to
        # let ONNX Runtime send it. Unless set already.
        "ORT_DISABLE_TELEMETRY": "1",
        **os.environ,
        "BASE_DATA": settings.BASE_DATA,
        "BASE_LOGS": settings.LOGS_ROOT,
        "LOG_LEVEL": settings.LOGGING.get("root", {}).get("level", DEFAULT_LOG_LEVEL),
        "PYTHONPATH": os.pathsep.join(pythonpath),
    }


def _service_script(service: str) -> str:

    if service == "image_similarity":
        return "image_similarity/main.py"
    return f"service/{service}/main.py"


def _service_command(service: str, replica: int = 0) -> list[str]:
    executable = named_executable(service)
    if executable is not None:
        return [executable, "service", service, *replica_arguments(replica)]
    return [sys.executable, _service_script(service), *replica_arguments(replica)]


def _is_service_process(cmdline: list[str] | None, service: str) -> bool:
    """Whether a process command line is one _service_command would produce."""
    if not cmdline or len(cmdline) < 2:
        return False
    if cmdline[-2:] == ["service", service]:
        return True
    script = cmdline[-1].replace("\\", "/")
    interpreter = os.path.basename(cmdline[0]).lower()
    return script.endswith(_service_script(service)) and "python" in interpreter


class StartOutcome(StrEnum):
    """How a start of one sidecar ended; only the first two are a running one."""

    STARTED = "started"
    ALREADY_RUNNING = "already_running"
    DISABLED = "disabled"
    UNKNOWN = "unknown"
    PORT_CONFLICT = "port_conflict"
    EXITED = "exited"
    TIMED_OUT = "timed_out"

    @property
    def ok(self) -> bool:
        return self in (StartOutcome.STARTED, StartOutcome.ALREADY_RUNNING)


def start_service(service: str) -> bool:
    """Start one sidecar and wait until it answers; see start_services."""
    return start_services([service])[service]


def start_services(services: Iterable[str]) -> dict[str, bool]:
    """Start the sidecars, then wait until each one answers its health check.

    A sidecar counts as started once it answers as itself. One that exits
    while it is waited for failed, and the log says why: the port and the
    program holding it, when that is the reason (#2324). Popen returning
    said nothing: a sidecar whose port was taken died right away, the log
    said "started successfully", and the watchdog restarted it every minute.

    All of them are started first and waited for together, so the start
    takes as long as the slowest sidecar, not the sum of them. One that is
    still silent after START_TIMEOUT_SECONDS did not start: it is left
    running, and the watchdog restarts it if it stays silent (HUNG).
    """
    outcomes: dict[str, StartOutcome] = {}
    launched: dict[str, subprocess.Popen[bytes]] = {}
    for service in services:
        _start_errors.pop(service, None)
        outcome = _refused_start(service)
        if outcome is not None:
            outcomes[service] = outcome
            continue
        process = subprocess.Popen(
            _service_command(service), env=_service_environment()
        )
        _processes[service] = process
        launched[service] = process
    outcomes.update(_wait_until_up(launched))
    return {service: outcome.ok for service, outcome in outcomes.items()}


def _refused_start(service: str) -> StartOutcome | None:
    """Why the sidecar is not to be started now, or None to start it."""
    if not is_service_enabled(service):
        logger.info("Service '%s' not started: %s", service, disabled_reason(service))
        return StartOutcome.DISABLED
    if service not in SERVICES:
        logger.warning("Unknown service: %s", service)
        return StartOutcome.UNKNOWN
    if _answers_as_itself(service):
        logger.info("Service '%s' is already running", service)
        return StartOutcome.ALREADY_RUNNING
    conflict = port_conflict(service)
    if conflict is not None:
        _start_failed(service, conflict)
        return StartOutcome.PORT_CONFLICT
    return None


def _start_failed(service: str, reason: str) -> None:
    _start_errors[service] = reason
    _log_error_once(
        "Service '%s' could not start: %s. Stop that program, or move the "
        "service to a free port with %s",
        service,
        reason,
        port_variable(service),
    )


def _wait_until_up(
    launched: dict[str, subprocess.Popen[bytes]],
) -> dict[str, StartOutcome]:
    """Wait for each just started sidecar to answer, exit, or run out of time."""
    results: dict[str, StartOutcome] = {}
    pending = dict(launched)
    deadline = time.monotonic() + START_TIMEOUT_SECONDS
    while pending:
        for service, process in list(pending.items()):
            if _answers_as_itself(service):
                logger.info(
                    "Service '%s' started on port %s", service, SERVICES[service]
                )
                results[service] = StartOutcome.STARTED
            elif process.poll() is not None:
                results[service] = StartOutcome.EXITED
                _exited_during_start(service, process.returncode)
            else:
                continue
            del pending[service]
        if not pending or time.monotonic() >= deadline:
            break
        time.sleep(START_POLL_SECONDS)
    for service in pending:
        _start_timed_out(service)
        results[service] = StartOutcome.TIMED_OUT
    return results


def _start_timed_out(service: str) -> None:
    reason = (
        f"it has not answered on port {SERVICES[service]} within "
        f"{START_TIMEOUT_SECONDS:.0f} s"
    )
    _start_errors[service] = reason
    logger.warning(
        "Service '%s' could not start: %s. It is left running in case it is only "
        "slow to load; the watchdog restarts it if it stays silent",
        service,
        reason,
    )


def _exited_during_start(service: str, returncode: int) -> None:
    conflict = port_conflict(service)
    if conflict is not None:
        _start_failed(service, conflict)
        return
    _start_errors[service] = f"it exited with code {returncode}"
    logger.error(
        "Service '%s' could not start: it exited with code %s; its own log "
        "lines above say why",
        service,
        returncode,
    )


def stop_service(service: str, only: Collection[int] | None = None) -> bool:
    """Stop every process running the sidecar: SIGTERM, then SIGKILL for any
    still there after STOP_GRACE_SECONDS. With ``only``, just the processes
    among those PIDs: the standalone build's own (#2316).

    psutil rather than `ps | grep | kill`: the standalone build runs on Windows,
    where neither exists, and its sidecars are the binary itself, which no
    "python" pattern would match.
    """
    import psutil

    processes = []
    try:
        for process in replica_processes(service).get(0, []):
            if only is not None and process.info["pid"] not in only:
                continue
            try:
                process.terminate()
                processes.append(process)
            except psutil.NoSuchProcess:
                pass
            except psutil.Error as e:
                logger.error("Failed to stop service '%s': %s", service, e)

        # Waiting on a child also reaps it.
        _, alive = psutil.wait_procs(processes, timeout=STOP_GRACE_SECONDS)
        for process in alive:
            logger.warning(
                "Service '%s' with PID %s ignored SIGTERM for %s s; killing it",
                service,
                process.info["pid"],
                STOP_GRACE_SECONDS,
            )
            try:
                process.kill()
            except psutil.NoSuchProcess:
                pass
        psutil.wait_procs(alive, timeout=STOP_GRACE_SECONDS)
    except (psutil.Error, OSError) as e:
        logger.error("An error occurred while stopping service '%s': %s", service, e)
        return False
    finally:
        handle = _processes.pop(service, None)
        if handle is not None:
            handle.poll()

    for process in processes:
        logger.info(
            "Service '%s' with PID %s stopped successfully",
            service,
            process.info["pid"],
        )
    if not processes:
        logger.warning("Service '%s' is not running", service)
    return bool(processes)


_replica_handles: dict[tuple[str, int], subprocess.Popen[bytes]] = {}


def replica_of(cmdline: list[str] | None, service: str) -> int | None:
    if not cmdline:
        return None
    if len(cmdline) >= 2 and cmdline[-2] == REPLICA_FLAG:
        try:
            index = int(cmdline[-1])
        except ValueError:
            return None
        base = cmdline[:-2]
    else:
        index, base = 0, cmdline
    return index if _is_service_process(base, service) else None


def replica_processes(service: str) -> dict[int, list[psutil.Process]]:
    return sidecar_processes().get(service, {})


def probe_replica(service: str, index: int) -> tuple[Probe, dict[str, Any] | None]:
    from api.runtime.http_timeouts import HEALTH_CHECK

    url = sidecars.replica_url(service, index, "/health")
    try:
        response = requests.get(url, timeout=HEALTH_CHECK)
    except requests.RequestException:
        return Probe.SILENT, None
    body = (
        _sidecar_health(response, service, index)
        if response.status_code == HTTP_OK
        else None
    )
    if body is None:
        port = replica_port(SERVICES[service], index)
        _log_error_once(
            "Port %s answers but is not LibrePhotos' %s replica %s%s",
            port,
            service,
            index,
            _owner_suffix(port),
        )
        return Probe.FOREIGN, None
    return Probe.ANSWERED, body


def replica_conflict(service: str, index: int) -> str | None:
    port = replica_port(SERVICES[service], index)
    if bind_error(LOOPBACK, port) is None:
        return None
    owner = port_owner(port)
    if owner is None:
        return None if index in replica_processes(service) else f"port {port} is used"
    import psutil

    try:
        if replica_of(psutil.Process(owner.pid).cmdline(), service) == index:
            return None
    except psutil.Error:
        return None
    return f"port {port} is used by {owner.name or 'another program'} (process ID {owner.pid})"


def start_replicas(
    service: str, indices: Iterable[int], threads: int = 0
) -> dict[int, StartOutcome]:
    outcomes: dict[int, StartOutcome] = {}
    launched: dict[int, subprocess.Popen[bytes]] = {}
    environment = _service_environment()
    if threads:
        environment["ONNX_INTRA_OP_THREADS"] = str(threads)
    for index in indices:
        conflict = replica_conflict(service, index)
        if conflict is not None:
            _log_error_once(
                "Replica %s of %s could not start: %s", index, service, conflict
            )
            outcomes[index] = StartOutcome.PORT_CONFLICT
            continue
        process = subprocess.Popen(_service_command(service, index), env=environment)
        _replica_handles[(service, index)] = process
        launched[index] = process
    deadline = time.monotonic() + START_TIMEOUT_SECONDS
    while launched:
        for index, process in list(launched.items()):
            if probe_replica(service, index)[0] is Probe.ANSWERED:
                logger.info(
                    "Replica %s of %s started on port %s",
                    index,
                    service,
                    replica_port(SERVICES[service], index),
                )
                outcomes[index] = StartOutcome.STARTED
            elif process.poll() is not None:
                logger.error(
                    "Replica %s of %s exited with code %s while starting",
                    index,
                    service,
                    process.returncode,
                )
                outcomes[index] = StartOutcome.EXITED
            else:
                continue
            del launched[index]
        if not launched or time.monotonic() >= deadline:
            break
        time.sleep(START_POLL_SECONDS)
    for index in launched:
        logger.warning("Replica %s of %s has not answered yet", index, service)
        outcomes[index] = StartOutcome.TIMED_OUT
    return outcomes


def stop_replica(service: str, index: int, only: Collection[int] | None = None) -> bool:
    import psutil

    processes = [
        process
        for process in replica_processes(service).get(index, [])
        if only is None or process.pid in only
    ]
    for process in processes:
        try:
            process.terminate()
        except psutil.Error:
            pass
    _, alive = psutil.wait_procs(processes, timeout=STOP_GRACE_SECONDS)
    for process in alive:
        try:
            process.kill()
        except psutil.Error:
            pass
    psutil.wait_procs(alive, timeout=STOP_GRACE_SECONDS)
    handle = _replica_handles.pop((service, index), None)
    if handle is not None:
        handle.poll()
    if processes:
        logger.info("Replica %s of %s stopped", index, service)
    return bool(processes)


def stop_extra_replicas(service: str, only: Collection[int] | None = None) -> None:
    for index in sorted(replica_processes(service)):
        if index > 0:
            stop_replica(service, index, only)


def replica_rss_mb(running: dict[int, list[psutil.Process]]) -> dict[int, int]:
    import psutil

    sizes: dict[int, int] = {}
    for index, processes in running.items():
        for process in processes:
            try:
                rss = process.memory_info().rss
            except psutil.Error:
                continue
            sizes[index] = sizes.get(index, 0) + rss // (1 << 20)
    return sizes


def sidecar_rss_mb() -> dict[str, dict[int, int]]:
    return {
        service: replica_rss_mb(running)
        for service, running in sidecar_processes().items()
    }


def restart_service(service: str) -> bool:
    stop_service(service)
    return start_service(service)
