from __future__ import annotations

import os
import struct
import tempfile
from collections.abc import Iterator, Sequence
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from typing import BinaryIO

import brotli

from api.mime import JPEG_XL_EXTENSION, extension

CONTAINER_SIGNATURE = b"\x00\x00\x00\x0cJXL \r\n\x87\n"
METADATA_BOX_TYPES = {b"exif": b"Exif", b"xml ": b"xml ", b"jumb": b"jumb"}
MAX_UNPACKED_METADATA_BYTES = 100_000_000
COPY_BUFFER_BYTES = 1024 * 1024
DECOMPRESS_CHUNK_BYTES = 64 * 1024


class InvalidBoxError(ValueError):
    pass


class MetadataTooLargeError(Exception):
    pass


@dataclass
class UnpackBudget:
    remaining: int

    def spend(self, size: int) -> None:
        self.remaining -= size
        if self.remaining < 0:
            raise MetadataTooLargeError("JPEG XL metadata is too large")


def _box_header(source: BinaryIO, file_size: int) -> tuple[bytes, bytes, int] | None:
    start = source.tell()
    header = source.read(8)
    if not header:
        return None
    if len(header) != 8:
        raise InvalidBoxError("truncated JPEG XL box header")
    size, box_type = struct.unpack(">I4s", header)
    header_size = 8
    if size == 1:
        extended = source.read(8)
        if len(extended) != 8:
            raise InvalidBoxError("truncated JPEG XL extended box header")
        size = struct.unpack(">Q", extended)[0]
        header += extended
        header_size = 16
    elif size == 0:
        size = file_size - start
    if size < header_size or start + size > file_size:
        raise InvalidBoxError("invalid JPEG XL box size")
    return box_type, header, size - header_size


def has_brotli_boxes(path: str) -> bool:
    if extension(path) != JPEG_XL_EXTENSION:
        return False
    try:
        with open(path, "rb") as source:
            if source.read(len(CONTAINER_SIGNATURE)) != CONTAINER_SIGNATURE:
                return False
            file_size = os.fstat(source.fileno()).st_size
            while source.tell() < file_size:
                header = _box_header(source, file_size)
                if header is None:
                    return False
                box_type, _, payload_size = header
                if box_type == b"brob":
                    return True
                source.seek(payload_size, os.SEEK_CUR)
    except InvalidBoxError, OSError:
        return False
    return False


def _decompress_limited(source: BinaryIO, size: int, budget: UnpackBudget) -> bytes:
    decompressor = brotli.Decompressor()
    parts: list[bytes] = []
    compressed_remaining = size
    while compressed_remaining or not decompressor.can_accept_more_data():
        chunk = b""
        if compressed_remaining and decompressor.can_accept_more_data():
            chunk = source.read(min(compressed_remaining, DECOMPRESS_CHUNK_BYTES))
            if not chunk:
                raise InvalidBoxError("truncated JPEG XL metadata box")
            compressed_remaining -= len(chunk)
        part = decompressor.process(chunk, output_buffer_limit=budget.remaining + 1)
        budget.spend(len(part))
        parts.append(part)
    if not decompressor.is_finished():
        raise ValueError("truncated Brotli-compressed JPEG XL metadata")
    return b"".join(parts)


def _copy_bytes(source: BinaryIO, target: BinaryIO, size: int) -> None:
    remaining = size
    while remaining:
        chunk = source.read(min(remaining, COPY_BUFFER_BYTES))
        if not chunk:
            raise InvalidBoxError("truncated JPEG XL box")
        target.write(chunk)
        remaining -= len(chunk)


def _write_box(target: BinaryIO, box_type: bytes, payload: bytes) -> None:
    size = len(payload) + 8
    target.write(struct.pack(">I4s", size, box_type))
    target.write(payload)


def _unpack_into(source: BinaryIO, target: BinaryIO) -> bool:
    file_size = os.fstat(source.fileno()).st_size
    if source.read(len(CONTAINER_SIGNATURE)) != CONTAINER_SIGNATURE:
        return False
    target.write(CONTAINER_SIGNATURE)
    budget = UnpackBudget(MAX_UNPACKED_METADATA_BYTES)
    changed = False
    while source.tell() < file_size:
        header = _box_header(source, file_size)
        if header is None:
            break
        box_type, raw_header, payload_size = header
        if box_type != b"brob":
            target.write(raw_header)
            _copy_bytes(source, target, payload_size)
            continue
        payload_start = source.tell()
        compressed_type = source.read(4)
        unpacked_type = METADATA_BOX_TYPES.get(compressed_type.lower())
        unpacked: bytes | None = None
        if unpacked_type is not None and payload_size >= len(compressed_type):
            try:
                unpacked = _decompress_limited(
                    source, payload_size - len(compressed_type), budget
                )
            except ValueError, brotli.error:
                unpacked = None
        if unpacked_type is None or unpacked is None:
            source.seek(payload_start)
            target.write(raw_header)
            _copy_bytes(source, target, payload_size)
            continue
        _write_box(target, unpacked_type, unpacked)
        changed = True
    return changed


@contextmanager
def unpacked_jpeg_xl(path: str) -> Iterator[str]:
    if not has_brotli_boxes(path):
        yield path
        return
    candidate = ""
    readable = path
    try:
        try:
            fd, candidate = tempfile.mkstemp(
                prefix="librephotos-jxl-", suffix=JPEG_XL_EXTENSION
            )
            with os.fdopen(fd, "wb") as target:
                with open(path, "rb") as source:
                    changed = _unpack_into(source, target)
            if changed:
                readable = candidate
        except InvalidBoxError, MetadataTooLargeError, OSError:
            pass
        yield readable
    finally:
        if candidate:
            try:
                os.unlink(candidate)
            except OSError:
                pass


@contextmanager
def readable_media_files(paths: Sequence[str]) -> Iterator[list[str]]:
    with ExitStack() as stack:
        yield [stack.enter_context(unpacked_jpeg_xl(path)) for path in paths]
