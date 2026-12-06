from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field


@dataclass
class WorkerSettings:
    queues: Sequence[str] = ()
    caps: Mapping[str, int] = field(default_factory=dict)
    poll_seconds: float = 1.0
    recycle_rss_mb: int = 0
    memory_limit_mb: int = 0
    watchdog_seconds: float = 2.0
    idle_exit_seconds: float = 0.0
    keep_warm: int = 0
    heap_release_seconds: float = 10.0
