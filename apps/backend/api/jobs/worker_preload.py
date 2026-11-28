from __future__ import annotations

import gc
import importlib
import logging

logger = logging.getLogger(__name__)

TASK_MODULES = (
    "api.jobs.worker",
    "api.directory_watcher",
    "api.directory_watcher.processing_jobs",
    "api.thumbnails.decoding",
)


def preload() -> None:
    import django
    from django.db import connections

    django.setup()
    try:
        for name in TASK_MODULES:
            importlib.import_module(name)
    finally:
        connections.close_all()
    gc.freeze()


try:
    preload()
except Exception:
    logger.exception("could not preload Django for the task workers")
