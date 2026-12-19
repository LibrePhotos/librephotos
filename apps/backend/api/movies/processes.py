from __future__ import annotations

import logging
import os
import tempfile
from collections.abc import Sequence
from typing import IO, Final

from api.runtime import binaries

logger = logging.getLogger(__name__)

WAIT_SECONDS: Final = 600.0


class RenderError(RuntimeError):
    pass


class Tool:
    def __init__(self, process: binaries.Process, log: IO[bytes], name: str) -> None:
        self.process = process
        self.log = log
        self.name = name

    def stderr_tail(self) -> str:
        try:
            self.log.flush()
            self.log.seek(0)
            return binaries.stderr_tail(self.log.read())
        except OSError, ValueError:
            return "no output"

    def finish(self, timeout: float = WAIT_SECONDS) -> None:
        status = binaries.wait(self.process, timeout)
        if status is None:
            binaries.kill(self.process)
            raise RenderError(f"{self.name} did not finish: {self.stderr_tail()}")
        if status != 0:
            raise RenderError(f"{self.name} exited with {status}: {self.stderr_tail()}")


class Processes:
    def __init__(self, folder: str) -> None:
        self.folder = folder
        self.tools: list[Tool] = []

    def start(
        self, name: str, args: Sequence[str], *, stdin_pipe: bool, stdout_pipe: bool
    ) -> Tool:
        log = tempfile.TemporaryFile(dir=self.folder)
        try:
            process = binaries.start_tool(
                "ffmpeg",
                args,
                stdin=binaries.PIPE if stdin_pipe else binaries.DEVNULL,
                stdout=binaries.PIPE if stdout_pipe else binaries.DEVNULL,
                stderr=log,
            )
        except binaries.ToolError:
            log.close()
            raise
        tool = Tool(process, log, name)
        self.tools.append(tool)
        return tool

    def stop(self, tool: Tool) -> None:
        if tool.process.poll() is None:
            binaries.kill(tool.process)
        for stream in (tool.process.stdin, tool.process.stdout):
            if stream is not None:
                try:
                    stream.close()
                except OSError:
                    pass
        tool.log.close()
        if tool in self.tools:
            self.tools.remove(tool)

    def close(self) -> None:
        for tool in list(self.tools):
            self.stop(tool)

    def __enter__(self) -> Processes:
        os.makedirs(self.folder, exist_ok=True)
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()
