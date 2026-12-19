from __future__ import annotations

import struct
from collections.abc import Iterator
from typing import IO, Final

LISTS: Final = frozenset({b"RIFF", b"LIST"})
MAX_CHUNK: Final = 256 * 1024 * 1024


class AviError(ValueError):
    pass


def _read_exactly(stream: IO[bytes], size: int) -> bytes | None:
    parts: list[bytes] = []
    remaining = size
    while remaining:
        part = stream.read(remaining)
        if not part:
            if remaining == size:
                return None
            raise AviError("the stream ended inside a chunk")
        parts.append(part)
        remaining -= len(part)
    return b"".join(parts)


def _skip(stream: IO[bytes], size: int) -> None:
    while size:
        part = stream.read(min(size, 1 << 20))
        if not part:
            raise AviError("the stream ended inside a chunk")
        size -= len(part)


def stream_chunks(stream: IO[bytes], wanted: tuple[bytes, ...]) -> Iterator[bytes]:
    while True:
        header = _read_exactly(stream, 8)
        if header is None:
            return
        fourcc, size = header[:4], struct.unpack("<I", header[4:])[0]
        if fourcc in LISTS:
            if _read_exactly(stream, 4) is None:
                return
            continue
        if size > MAX_CHUNK:
            raise AviError(f"a chunk of {size} bytes")
        padded = size + (size & 1)
        if fourcc[2:] in wanted:
            data = _read_exactly(stream, padded)
            if data is None:
                return
            yield data[:size]
        else:
            _skip(stream, padded)
