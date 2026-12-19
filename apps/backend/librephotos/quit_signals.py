from __future__ import annotations

import os
import signal
import threading
from collections.abc import Callable
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from types import FrameType

Task = Callable[[], None]
QUIT_SIGNALS = (signal.SIGTERM, signal.SIGINT)


def leave_to_the_relay(signum: int, frame: FrameType | None) -> None:
    return


def quit_on_signal(on_quit: Task) -> threading.Thread:
    read_end, write_end = os.pipe()
    os.set_blocking(write_end, False)
    signal.set_wakeup_fd(write_end, warn_on_full_buffer=False)
    relay = threading.Thread(
        target=relay_signals, args=(read_end, on_quit), daemon=True, name="signals"
    )
    relay.start()
    for number in QUIT_SIGNALS:
        signal.signal(number, leave_to_the_relay)
    return relay


def relay_signals(read_end: int, on_quit: Task) -> None:
    while True:
        received = os.read(read_end, 64)
        if not received:
            return
        if any(number in QUIT_SIGNALS for number in received):
            on_quit()
