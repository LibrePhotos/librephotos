from __future__ import annotations

import gc
import importlib
import multiprocessing
import sys
from collections.abc import Sequence
from types import ModuleType

import uvicorn
import uvicorn._subprocess
from django.urls import get_resolver

APPLICATION_MODULE = "librephotos.asgi"


def worker_count(argv: Sequence[str]) -> int:
    for index, argument in enumerate(argv):
        value = ""
        if argument == "--workers" and index + 1 < len(argv):
            value = argv[index + 1]
        elif argument.startswith("--workers="):
            value = argument.partition("=")[2]
        if value:
            try:
                return int(value)
            except ValueError:
                return 1
    return 1


def forks_preloaded(argv: Sequence[str]) -> bool:
    return sys.platform == "linux" and worker_count(argv) > 1 and "--reload" not in argv


def fork_workers(subprocess_module: ModuleType) -> None:
    if sys.platform == "linux":
        subprocess_module.__dict__["spawn"] = multiprocessing.get_context("fork")


def load_urlconf() -> int:
    return len(get_resolver().reverse_dict)


def preload() -> None:
    importlib.import_module(APPLICATION_MODULE)
    load_urlconf()
    gc.freeze()
    fork_workers(uvicorn._subprocess)


def main(argv: Sequence[str]) -> None:
    if forks_preloaded(argv):
        preload()
    uvicorn.main.main(args=list(argv), prog_name="uvicorn")


if __name__ == "__main__":
    main(sys.argv[1:])
