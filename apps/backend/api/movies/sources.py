from __future__ import annotations

import queue
import threading
from collections.abc import Sequence
from typing import TYPE_CHECKING, Final, Protocol

from api.lazy_import import LazyModule
from api.movies import avi
from api.movies.frames import Canvas, Frame, black
from api.movies.processes import Processes, RenderError

if TYPE_CHECKING:
    import cv2
    import numpy as np
else:
    cv2 = LazyModule("cv2")
    np = LazyModule("numpy")

QUEUED_FRAMES: Final = 8
STALL_SECONDS: Final = 300.0
PUT_SECONDS: Final = 0.5
VIDEO_CHUNKS: Final = (b"dc", b"db")


class FrameSource(Protocol):
    def next_frame(self) -> Frame: ...

    def close(self) -> None: ...


class StillFrames:
    def __init__(self, frame: Frame) -> None:
        self.frame = frame

    def next_frame(self) -> Frame:
        return self.frame

    def close(self) -> None:
        return None


class _Ended:
    pass


ENDED: Final = _Ended()


class VideoFrames:
    def __init__(
        self, processes: Processes, args: Sequence[str], size: tuple[int, int]
    ) -> None:
        self.processes = processes
        self.canvas = Canvas(size)
        self.size = size
        self.last: Frame | None = None
        self.ended = False
        self.stopping = threading.Event()
        self.frames: queue.Queue[Frame | BaseException | _Ended] = queue.Queue(
            QUEUED_FRAMES
        )
        self.tool = processes.start(
            "ffmpeg (clip)", args, stdin_pipe=False, stdout_pipe=True
        )
        self.thread = threading.Thread(target=self._read, daemon=True)
        self.thread.start()

    def _put(self, item: Frame | BaseException | _Ended) -> bool:
        while not self.stopping.is_set():
            try:
                self.frames.put(item, timeout=PUT_SECONDS)
            except queue.Full:
                continue
            return True
        return False

    def _read(self) -> None:
        stdout = self.tool.process.stdout
        if stdout is None:
            self._put(RenderError("the clip decoder has no output"))
            return
        try:
            for chunk in avi.stream_chunks(stdout, VIDEO_CHUNKS):
                picture = cv2.imdecode(np.frombuffer(chunk, np.uint8), cv2.IMREAD_COLOR)
                if picture is None:
                    raise RenderError("the clip decoder wrote a frame that is no JPEG")
                if not self._put(np.asarray(picture, dtype=np.uint8)):
                    return
            self.tool.finish()
        except (RenderError, avi.AviError, OSError, ValueError) as error:
            if not self.stopping.is_set():
                self._put(error)
            return
        self._put(ENDED)

    def next_frame(self) -> Frame:
        if not self.ended:
            try:
                item = self.frames.get(timeout=STALL_SECONDS)
            except queue.Empty:
                raise RenderError("the clip decoder stalled") from None
            if isinstance(item, BaseException):
                raise item
            if isinstance(item, _Ended):
                self.ended = True
            else:
                self.last = self.canvas.place(item)
        if self.last is None:
            self.last = black(self.size)
        return self.last

    def close(self) -> None:
        self.stopping.set()
        self.processes.stop(self.tool)
        self.thread.join(timeout=10)
