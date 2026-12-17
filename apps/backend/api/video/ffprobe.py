from __future__ import annotations

import json
import math
from collections.abc import Sequence
from typing import Final

from api.runtime import binaries

PROBE_TIMEOUT: Final = 30


def finite_number(value: object) -> float | None:
    try:
        number = float(str(value))
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def probe_json(args: Sequence[str]) -> dict[str, object] | None:
    try:
        completed = binaries.run_tool(
            "ffprobe", ["-v", "error", *args, "-of", "json"], timeout=PROBE_TIMEOUT
        )
    except binaries.ToolError:
        return None
    try:
        answer = json.loads(completed.stdout)
    except ValueError:
        return None
    return answer if isinstance(answer, dict) else None
