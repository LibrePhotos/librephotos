from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import stat
import tempfile
import unicodedata
import zipfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from api.metadata.takeout import JsonListing, find_takeout_json
from api.mime import IMAGE_EXTENSIONS, RAW_EXTENSIONS, VIDEO_EXTENSIONS

try:
    import fcntl
except ImportError:
    fcntl = None

try:
    import msvcrt
except ImportError:
    msvcrt = None

logger = logging.getLogger(__name__)

IN_MEMORY_LIMIT_BYTES = 16 * 1024 * 1024
COPY_CHUNK_BYTES = 1024 * 1024
TAKEOUT_JSON_MAX_BYTES = 512 * 1024
MAX_STATE_FILE_BYTES = 64 * 1024 * 1024
MAX_ARCHIVE_PATH_LEN = 1024
RATIO_CHECK_MIN_BYTES = 10 * 1024 * 1024
NAME_LIMIT = 46
SUPPLEMENTAL_SUFFIX = ".supplemental-metadata"
SERIES_RE = re.compile(r"^(takeout-\d{8}T\d{6}Z)", re.IGNORECASE)
COUNTER_RE = re.compile(r"\(\d+\)$")

MEDIA_EXTENSIONS: frozenset[str] = IMAGE_EXTENSIONS | VIDEO_EXTENSIONS | RAW_EXTENSIONS

LayoutMode = Literal["shard", "relative"]


@dataclass(frozen=True)
class ImportConfig:
    dest_root: Path
    state_file: Path
    layout: LayoutMode = "shard"
    keep_json: bool = True
    delete_processed_zips: bool = False
    force_replay: bool = False
    dry_run: bool = False
    fsync_files: bool = False
    max_entry_bytes: int = 8 * 1024 * 1024 * 1024
    max_total_bytes: int = 500 * 1024 * 1024 * 1024
    max_entries_per_zip: int = 100_000
    max_compression_ratio: float = 100.0
    max_pending_sidecars: int = 20_000
    max_pending_sidecar_bytes: int = 64 * 1024 * 1024


class ArchiveSecurityError(ValueError):
    pass


class ArchiveBudgetExceededError(ArchiveSecurityError):
    pass


@dataclass
class PayloadRecord:
    sha256: str
    dest_path: str
    extension: str
    size: int


@dataclass
class SourcePathRecord:
    series_id: str
    logical_path: str
    sha256: str
    dest_path: str


@dataclass
class SidecarRecord:
    series_id: str
    sidecar_path: str
    target_path: str
    sha256: str
    dest_path: str
    content_sha256: str = ""


@dataclass
class PendingSidecar:
    series_id: str
    sidecar_path: str
    target_path: str
    content_json: str


@dataclass
class ZipCheckpoint:
    name: str
    size: int
    mtime_ns: int
    errors: int
    deleted: bool


@dataclass
class ImportState:
    completed_zips: dict[str, ZipCheckpoint] = field(default_factory=dict)
    payloads: dict[str, PayloadRecord] = field(default_factory=dict)
    source_paths: dict[str, SourcePathRecord] = field(default_factory=dict)
    sidecars: dict[str, SidecarRecord] = field(default_factory=dict)
    pending_sidecars: dict[str, PendingSidecar] = field(default_factory=dict)
    pending_scan_files: list[str] = field(default_factory=list)


@dataclass
class ImportSummary:
    zips_processed: int = 0
    zips_skipped: int = 0
    zips_deleted: int = 0
    media_added: int = 0
    media_deduplicated: int = 0
    sidecars_associated: int = 0
    sidecars_pending: int = 0
    sidecar_conflicts: int = 0
    errors: int = 0
    imported_files: list[str] = field(default_factory=list)


@dataclass
class ImportContext:
    config: ImportConfig
    state: ImportState
    summary: ImportSummary
    dest_root_resolved: Path = field(default_factory=Path)
    created_dirs: set[Path] = field(default_factory=set)
    total_decompressed_bytes: int = 0
    pending_sidecar_bytes: int = 0


def extract_series_id(zip_path: Path) -> str:
    match = SERIES_RE.match(zip_path.name)
    if match is not None:
        return match.group(1)
    return zip_path.stem


def is_zip_symlink(info: zipfile.ZipInfo) -> bool:
    unix_mode = info.external_attr >> 16
    return stat.S_ISLNK(unix_mode)


def normalize_archive_path(raw_name: str) -> str | None:
    if "\x00" in raw_name or len(raw_name) > MAX_ARCHIVE_PATH_LEN:
        return None
    cleaned = unicodedata.normalize("NFC", raw_name.replace("\\", "/")).lstrip("/")
    if not cleaned or cleaned.endswith("/"):
        return None
    parts = cleaned.split("/")
    if ":" in parts[0]:
        return None
    if any(part in ("", ".", "..") for part in parts):
        return None
    return "/".join(parts)


def make_scoped_key(series_id: str, logical_path: str) -> str:
    return f"{series_id}::{logical_path}"


def split_logical_dir(logical_path: str) -> tuple[str, str]:
    if "/" in logical_path:
        directory, filename = logical_path.rsplit("/", 1)
        return directory, filename
    return "", logical_path


def resolve_sidecar_target_path(sidecar_path: str) -> str | None:
    if not sidecar_path.lower().endswith(".json"):
        return None
    directory, filename = split_logical_dir(sidecar_path)
    if filename.lower() == "metadata.json":
        return None
    stem = filename[:-5]
    counter = ""
    counter_match = COUNTER_RE.search(stem)
    if counter_match is not None:
        counter = counter_match.group(0)
        stem = stem[: counter_match.start()]
    for idx in range(len(SUPPLEMENTAL_SUFFIX), 0, -1):
        prefix = SUPPLEMENTAL_SUFFIX[:idx]
        if stem.endswith(prefix):
            candidate = stem[: -len(prefix)]
            if "." in candidate:
                stem = candidate
                break
    if counter and "." in stem:
        base, ext = stem.rsplit(".", 1)
        target_name = f"{base}{counter}.{ext}"
    else:
        target_name = f"{stem}{counter}"
    if not target_name or "." not in target_name:
        return None
    return f"{directory}/{target_name}" if directory else target_name


def match_sidecar_to_known_media(
    series_id: str,
    sidecar_path: str,
    source_paths: dict[str, SourcePathRecord],
) -> tuple[SourcePathRecord | None, bool]:
    sidecar_dir, sidecar_name = split_logical_dir(sidecar_path)
    listing = JsonListing.of([sidecar_name])
    matches: list[SourcePathRecord] = []
    for rec in source_paths.values():
        if rec.series_id != series_id:
            continue
        media_dir, media_name = split_logical_dir(rec.logical_path)
        if media_dir != sidecar_dir:
            continue
        if find_takeout_json(media_name, listing) is not None:
            matches.append(rec)
            if len(matches) > 1:
                return None, True
    if len(matches) == 1:
        return matches[0], False
    return None, False


def is_takeout_media_json(raw_bytes: bytes) -> bool:
    if not raw_bytes or len(raw_bytes) > TAKEOUT_JSON_MAX_BYTES:
        return False
    try:
        parsed = json.loads(raw_bytes.decode("utf-8"))
    except UnicodeDecodeError, json.JSONDecodeError, RecursionError:
        return False
    return isinstance(parsed, dict) and isinstance(parsed.get("photoTakenTime"), dict)


def fsync_directory(dir_path: Path) -> None:
    if os.name != "posix":
        return
    fd = os.open(str(dir_path), os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


@contextmanager
def acquire_state_lock(state_file: Path) -> Iterator[None]:
    state_file.parent.mkdir(parents=True, exist_ok=True)
    lock_path = state_file.with_name(f"{state_file.name}.lock")
    if lock_path.is_symlink():
        raise ArchiveSecurityError("state lock symlink rejected")
    with lock_path.open("a+b") as handle:
        if fcntl is not None:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
        elif msvcrt is not None:
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
        try:
            yield
        finally:
            if fcntl is not None:
                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
            elif msvcrt is not None:
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)


def load_state(state_file: Path) -> ImportState:
    if not state_file.exists():
        return ImportState()
    if state_file.is_symlink():
        raise ArchiveSecurityError("state file symlink rejected")
    if state_file.stat().st_size > MAX_STATE_FILE_BYTES:
        raise ArchiveSecurityError("state file exceeds MAX_STATE_FILE_BYTES")
    raw = json.loads(state_file.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        return ImportState()
    return ImportState(
        completed_zips={
            k: ZipCheckpoint(**v) for k, v in raw.get("completed_zips", {}).items()
        },
        payloads={k: PayloadRecord(**v) for k, v in raw.get("payloads", {}).items()},
        source_paths={
            k: SourcePathRecord(**v) for k, v in raw.get("source_paths", {}).items()
        },
        sidecars={k: SidecarRecord(**v) for k, v in raw.get("sidecars", {}).items()},
        pending_sidecars={
            k: PendingSidecar(**v) for k, v in raw.get("pending_sidecars", {}).items()
        },
        pending_scan_files=list(raw.get("pending_scan_files", [])),
    )


def save_state(state_file: Path, state: ImportState) -> None:
    if state_file.is_symlink():
        raise ArchiveSecurityError("state file symlink rejected")
    state_file.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "completed_zips": {k: vars(v) for k, v in state.completed_zips.items()},
        "payloads": {k: vars(v) for k, v in state.payloads.items()},
        "source_paths": {k: vars(v) for k, v in state.source_paths.items()},
        "sidecars": {k: vars(v) for k, v in state.sidecars.items()},
        "pending_sidecars": {k: vars(v) for k, v in state.pending_sidecars.items()},
        "pending_scan_files": state.pending_scan_files,
    }
    serialized = json.dumps(payload, separators=(",", ":"))
    serialized_bytes = serialized.encode("utf-8")
    if len(serialized_bytes) > MAX_STATE_FILE_BYTES:
        raise ArchiveSecurityError("serialized state exceeds MAX_STATE_FILE_BYTES")
    tmp_path = state_file.with_name(f"{state_file.name}.tmp.{os.getpid()}")
    with tmp_path.open("wb") as handle:
        handle.write(serialized_bytes)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp_path, state_file)
    fsync_directory(state_file.parent)


def assert_safe_destination(dest: Path, dest_root_resolved: Path) -> None:
    if dest.is_symlink():
        raise ArchiveSecurityError("refusing to write through symlink destination")
    try:
        rel_parent = dest.parent.relative_to(dest_root_resolved)
    except ValueError:
        try:
            rel_parent = dest.parent.resolve().relative_to(dest_root_resolved)
        except ValueError as exc:
            raise ArchiveSecurityError("destination escapes dest_root") from exc
    current = dest_root_resolved
    for part in rel_parent.parts:
        current = current / part
        if current.is_symlink():
            raise ArchiveSecurityError("refusing to write through symlink parent")
        if current.exists() and not current.resolve().is_relative_to(
            dest_root_resolved
        ):
            raise ArchiveSecurityError("destination escapes dest_root")


def ensure_safe_parent_dir(
    dest: Path,
    dest_root_resolved: Path | None = None,
    created_dirs: set[Path] | None = None,
    *,
    create: bool = True,
) -> None:
    parent = dest.parent
    if dest_root_resolved is not None:
        if dest.is_symlink():
            raise ArchiveSecurityError("refusing to write through symlink destination")
        try:
            rel_parent = parent.relative_to(dest_root_resolved)
        except ValueError:
            rel_parent = parent.relative_to(dest_root_resolved)
        current = dest_root_resolved
        for part in rel_parent.parts:
            current = current / part
            if current.is_symlink():
                raise ArchiveSecurityError("refusing to write through symlink parent")
            if current.exists():
                if not current.resolve().is_relative_to(dest_root_resolved):
                    raise ArchiveSecurityError("destination escapes dest_root")
            elif create:
                current.mkdir(exist_ok=True)
        if create and created_dirs is not None:
            created_dirs.add(parent)
        return
    if not create:
        return
    if created_dirs is not None:
        if parent in created_dirs:
            return
        parent.mkdir(parents=True, exist_ok=True)
        created_dirs.add(parent)
        return
    parent.mkdir(parents=True, exist_ok=True)


def hash_file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while True:
            chunk = handle.read(COPY_CHUNK_BYTES)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest().upper()


def atomic_write_bytes(
    dest: Path,
    data: bytes,
    *,
    fsync_file: bool = False,
    created_dirs: set[Path] | None = None,
    dest_root_resolved: Path | None = None,
) -> None:
    ensure_safe_parent_dir(dest, dest_root_resolved, created_dirs, create=True)
    if dest_root_resolved is not None:
        assert_safe_destination(dest, dest_root_resolved)
    fd, part_name = tempfile.mkstemp(
        dir=dest.parent,
        prefix=f".{dest.name}.",
        suffix=".part",
    )
    part = Path(part_name)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            if fsync_file:
                handle.flush()
                os.fsync(handle.fileno())
        os.replace(part, dest)
        if fsync_file:
            fsync_directory(dest.parent)
    except OSError:
        if part.exists():
            part.unlink()
        raise


def atomic_move_temp_file(
    src_temp: Path,
    dest: Path,
    *,
    fsync_file: bool = False,
    created_dirs: set[Path] | None = None,
    dest_root_resolved: Path | None = None,
) -> None:
    ensure_safe_parent_dir(dest, dest_root_resolved, created_dirs, create=True)
    if dest_root_resolved is not None:
        assert_safe_destination(dest, dest_root_resolved)
    fd, part_name = tempfile.mkstemp(
        dir=dest.parent,
        prefix=f".{dest.name}.",
        suffix=".part",
    )
    part = Path(part_name)
    try:
        with src_temp.open("rb") as src, os.fdopen(fd, "wb") as dst:
            while True:
                chunk = src.read(COPY_CHUNK_BYTES)
                if not chunk:
                    break
                dst.write(chunk)
            if fsync_file:
                dst.flush()
                os.fsync(dst.fileno())
        os.replace(part, dest)
        if fsync_file:
            fsync_directory(dest.parent)
    except OSError:
        if part.exists():
            part.unlink()
        raise


def compute_media_dest(
    config: ImportConfig,
    sha256: str,
    ext: str,
    logical_path: str,
    dest_root_resolved: Path | None = None,
) -> Path:
    root = dest_root_resolved if dest_root_resolved is not None else config.dest_root
    if config.layout == "relative":
        return root / logical_path
    shard = sha256[:3].upper()
    return root / shard / f"{sha256}{ext}"


def check_decompression_limits(
    entry_total: int,
    compress_size: int,
    ctx: ImportContext,
) -> None:
    if entry_total > ctx.config.max_entry_bytes:
        raise ArchiveSecurityError("zip entry exceeds max_entry_bytes")
    if ctx.total_decompressed_bytes > ctx.config.max_total_bytes:
        raise ArchiveBudgetExceededError("archive exceeds max_total_bytes")
    if (
        entry_total >= RATIO_CHECK_MIN_BYTES
        and compress_size > 0
        and (entry_total / compress_size) > ctx.config.max_compression_ratio
    ):
        raise ArchiveSecurityError("zip entry exceeds max_compression_ratio")


def stream_zip_entry(
    zf: zipfile.ZipFile,
    info: zipfile.ZipInfo,
    ctx: ImportContext,
) -> tuple[str, int, bytes | None, Path | None]:
    digest = hashlib.sha256()
    mem_chunks: list[bytes] = []
    tmp_path: Path | None = None
    tmp_file = None
    total = 0
    spill_immediately = info.file_size > IN_MEMORY_LIMIT_BYTES
    try:
        with zf.open(info, "r") as stream:
            while True:
                chunk = stream.read(COPY_CHUNK_BYTES)
                if not chunk:
                    break
                total += len(chunk)
                ctx.total_decompressed_bytes += len(chunk)
                check_decompression_limits(total, info.compress_size, ctx)
                digest.update(chunk)
                if tmp_file is not None:
                    tmp_file.write(chunk)
                elif not spill_immediately and total <= IN_MEMORY_LIMIT_BYTES:
                    mem_chunks.append(chunk)
                else:
                    fd, tmp_name = tempfile.mkstemp(prefix="lp_takeout_", suffix=".tmp")
                    tmp_path = Path(tmp_name)
                    tmp_file = os.fdopen(fd, "wb")
                    for buffered in mem_chunks:
                        tmp_file.write(buffered)
                    mem_chunks.clear()
                    tmp_file.write(chunk)
        if tmp_file is not None:
            tmp_file.close()
            tmp_file = None
        if tmp_path is not None:
            return digest.hexdigest().upper(), total, None, tmp_path
        return digest.hexdigest().upper(), total, b"".join(mem_chunks), None
    except Exception:
        if tmp_file is not None:
            tmp_file.close()
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink()
        raise


def record_scan_target(ctx: ImportContext, dest_path: Path) -> None:
    path_str = str(dest_path)
    if path_str not in ctx.summary.imported_files:
        ctx.summary.imported_files.append(path_str)
    if path_str not in ctx.state.pending_scan_files:
        ctx.state.pending_scan_files.append(path_str)


def write_sidecar_for_payload(
    ctx: ImportContext,
    payload_dest: Path,
    scoped_sidecar: str,
    raw_bytes: bytes,
) -> tuple[Path, bool]:
    sidecar_dest = Path(f"{payload_dest}.json")
    if ctx.config.dry_run:
        return sidecar_dest, False
    fsync = ctx.config.fsync_files or ctx.config.delete_processed_zips
    ensure_safe_parent_dir(
        sidecar_dest, ctx.dest_root_resolved, ctx.created_dirs, create=False
    )
    if not sidecar_dest.exists():
        atomic_write_bytes(
            sidecar_dest,
            raw_bytes,
            fsync_file=fsync,
            created_dirs=ctx.created_dirs,
            dest_root_resolved=ctx.dest_root_resolved,
        )
        return sidecar_dest, False
    assert_safe_destination(sidecar_dest, ctx.dest_root_resolved)
    if sidecar_dest.read_bytes() == raw_bytes:
        return sidecar_dest, False
    alt_key = hashlib.sha256(
        scoped_sidecar.encode("utf-8") + b"\x00" + raw_bytes
    ).hexdigest()[:16]
    alt_dest = ctx.dest_root_resolved / ".takeout_sidecars" / f"{alt_key}.json"
    if not alt_dest.exists():
        atomic_write_bytes(
            alt_dest,
            raw_bytes,
            fsync_file=fsync,
            created_dirs=ctx.created_dirs,
            dest_root_resolved=ctx.dest_root_resolved,
        )
    return alt_dest, True


def reconcile_pending_sidecar(
    ctx: ImportContext,
    scoped_target: str,
    source_rec: SourcePathRecord,
) -> None:
    media_dir, media_name = split_logical_dir(source_rec.logical_path)
    matched_keys: list[str] = []
    for key, pending in list(ctx.state.pending_sidecars.items()):
        if pending.series_id != source_rec.series_id:
            continue
        if make_scoped_key(pending.series_id, pending.target_path) == scoped_target:
            matched_keys.append(key)
            continue
        pend_dir, pend_name = split_logical_dir(pending.sidecar_path)
        if pend_dir == media_dir and find_takeout_json(
            media_name, JsonListing.of([pend_name])
        ):
            matched_keys.append(key)

    for key in matched_keys:
        pending = ctx.state.pending_sidecars.get(key)
        if pending is None:
            continue
        pending_bytes = pending.content_json.encode("utf-8")
        raw_sha256 = hashlib.sha256(pending_bytes).hexdigest().upper()
        scoped_sidecar = make_scoped_key(pending.series_id, pending.sidecar_path)
        existing_sc = ctx.state.sidecars.get(scoped_sidecar)
        if (
            existing_sc is not None
            and existing_sc.sha256 == source_rec.sha256
            and existing_sc.content_sha256 == raw_sha256
            and Path(existing_sc.dest_path).is_file()
        ):
            ctx.state.pending_sidecars.pop(key, None)
            ctx.pending_sidecar_bytes = max(
                0, ctx.pending_sidecar_bytes - len(pending_bytes)
            )
            continue
        sidecar_dest, conflict = write_sidecar_for_payload(
            ctx,
            Path(source_rec.dest_path),
            scoped_sidecar,
            pending_bytes,
        )
        if conflict:
            ctx.summary.sidecar_conflicts += 1
            logger.warning(
                "takeout import preserved differing sidecar for shared payload: %s",
                sidecar_dest.name,
            )
        ctx.state.sidecars[scoped_sidecar] = SidecarRecord(
            series_id=pending.series_id,
            sidecar_path=pending.sidecar_path,
            target_path=source_rec.logical_path,
            sha256=source_rec.sha256,
            dest_path=str(sidecar_dest),
            content_sha256=raw_sha256,
        )
        ctx.state.pending_sidecars.pop(key, None)
        ctx.pending_sidecar_bytes = max(
            0, ctx.pending_sidecar_bytes - len(pending_bytes)
        )
        ctx.summary.sidecars_associated += 1
        record_scan_target(ctx, Path(source_rec.dest_path))


def process_media_entry(
    zf: zipfile.ZipFile,
    info: zipfile.ZipInfo,
    series_id: str,
    logical_path: str,
    ctx: ImportContext,
) -> None:
    ext = Path(logical_path).suffix.lower()
    sha256, size, mem_bytes, tmp_path = stream_zip_entry(zf, info, ctx)
    fsync = ctx.config.fsync_files or ctx.config.delete_processed_zips
    try:
        if size == 0:
            return
        existing = ctx.state.payloads.get(sha256)
        if existing is not None and (
            ctx.config.dry_run or Path(existing.dest_path).is_file()
        ):
            dest_path = Path(existing.dest_path)
            ctx.summary.media_deduplicated += 1
        else:
            dest_path = compute_media_dest(
                ctx.config,
                sha256,
                ext,
                logical_path,
                dest_root_resolved=ctx.dest_root_resolved,
            )
            ensure_safe_parent_dir(
                dest_path, ctx.dest_root_resolved, ctx.created_dirs, create=False
            )
            assert_safe_destination(dest_path, ctx.dest_root_resolved)
            if (
                not ctx.config.dry_run
                and dest_path.exists()
                and ctx.config.layout == "relative"
                and hash_file_sha256(dest_path) != sha256
            ):
                dest_path = dest_path.with_name(
                    f"{dest_path.stem}_{sha256[:8]}{dest_path.suffix}"
                )
                assert_safe_destination(dest_path, ctx.dest_root_resolved)
            if not ctx.config.dry_run and not dest_path.exists():
                if mem_bytes is not None:
                    atomic_write_bytes(
                        dest_path,
                        mem_bytes,
                        fsync_file=fsync,
                        created_dirs=ctx.created_dirs,
                        dest_root_resolved=ctx.dest_root_resolved,
                    )
                elif tmp_path is not None:
                    atomic_move_temp_file(
                        tmp_path,
                        dest_path,
                        fsync_file=fsync,
                        created_dirs=ctx.created_dirs,
                        dest_root_resolved=ctx.dest_root_resolved,
                    )
            ctx.state.payloads[sha256] = PayloadRecord(
                sha256=sha256,
                dest_path=str(dest_path),
                extension=ext,
                size=size,
            )
            ctx.summary.media_added += 1
            record_scan_target(ctx, dest_path)

        scoped_path = make_scoped_key(series_id, logical_path)
        source_rec = ctx.state.source_paths.get(scoped_path)
        if (
            source_rec is None
            or source_rec.sha256 != sha256
            or source_rec.dest_path != str(dest_path)
        ):
            if source_rec is not None:
                stale_sidecars = [
                    key
                    for key, rec in ctx.state.sidecars.items()
                    if rec.series_id == series_id and rec.target_path == logical_path
                ]
                for key in stale_sidecars:
                    del ctx.state.sidecars[key]
            source_rec = SourcePathRecord(
                series_id=series_id,
                logical_path=logical_path,
                sha256=sha256,
                dest_path=str(dest_path),
            )
            ctx.state.source_paths[scoped_path] = source_rec
        reconcile_pending_sidecar(ctx, scoped_path, source_rec)
    finally:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink()


def process_sidecar_entry(
    zf: zipfile.ZipFile,
    info: zipfile.ZipInfo,
    series_id: str,
    logical_path: str,
    ctx: ImportContext,
) -> None:
    if not ctx.config.keep_json or info.file_size > TAKEOUT_JSON_MAX_BYTES:
        return
    target_path = resolve_sidecar_target_path(logical_path)
    if target_path is None:
        return
    with zf.open(info, "r") as stream:
        raw_bytes = stream.read(TAKEOUT_JSON_MAX_BYTES + 1)
    ctx.total_decompressed_bytes += len(raw_bytes)
    if ctx.total_decompressed_bytes > ctx.config.max_total_bytes:
        raise ArchiveBudgetExceededError("archive exceeds max_total_bytes")
    if len(raw_bytes) > TAKEOUT_JSON_MAX_BYTES:
        raise ArchiveSecurityError("sidecar json exceeds TAKEOUT_JSON_MAX_BYTES")
    if not is_takeout_media_json(raw_bytes):
        return

    raw_sha256 = hashlib.sha256(raw_bytes).hexdigest().upper()
    scoped_sidecar = make_scoped_key(series_id, logical_path)
    scoped_target = make_scoped_key(series_id, target_path)
    source_rec = ctx.state.source_paths.get(scoped_target)
    if source_rec is None:
        matched_rec, ambiguous = match_sidecar_to_known_media(
            series_id, logical_path, ctx.state.source_paths
        )
        if ambiguous:
            return
        source_rec = matched_rec

    if source_rec is None:
        existing_pending = ctx.state.pending_sidecars.get(scoped_sidecar)
        if existing_pending is None:
            if (
                len(ctx.state.pending_sidecars) >= ctx.config.max_pending_sidecars
                or ctx.pending_sidecar_bytes + len(raw_bytes)
                > ctx.config.max_pending_sidecar_bytes
            ):
                raise ArchiveSecurityError("pending sidecar limit exceeded")
            ctx.state.pending_sidecars[scoped_sidecar] = PendingSidecar(
                series_id=series_id,
                sidecar_path=logical_path,
                target_path=target_path,
                content_json=raw_bytes.decode("utf-8"),
            )
            ctx.pending_sidecar_bytes += len(raw_bytes)
            ctx.summary.sidecars_pending += 1
        elif existing_pending.content_json.encode("utf-8") != raw_bytes:
            old_len = len(existing_pending.content_json.encode("utf-8"))
            if (
                ctx.pending_sidecar_bytes - old_len + len(raw_bytes)
                > ctx.config.max_pending_sidecar_bytes
            ):
                raise ArchiveSecurityError("pending sidecar limit exceeded")
            ctx.state.pending_sidecars[scoped_sidecar] = PendingSidecar(
                series_id=series_id,
                sidecar_path=logical_path,
                target_path=target_path,
                content_json=raw_bytes.decode("utf-8"),
            )
            ctx.pending_sidecar_bytes = (
                ctx.pending_sidecar_bytes - old_len + len(raw_bytes)
            )
        return

    existing_sc = ctx.state.sidecars.get(scoped_sidecar)
    if (
        existing_sc is not None
        and existing_sc.sha256 == source_rec.sha256
        and existing_sc.content_sha256 == raw_sha256
        and (ctx.config.dry_run or Path(existing_sc.dest_path).is_file())
    ):
        return

    sidecar_dest, conflict = write_sidecar_for_payload(
        ctx,
        Path(source_rec.dest_path),
        scoped_sidecar,
        raw_bytes,
    )
    if conflict:
        ctx.summary.sidecar_conflicts += 1
        logger.warning(
            "takeout import preserved differing sidecar for shared payload: %s",
            sidecar_dest.name,
        )
    ctx.state.sidecars[scoped_sidecar] = SidecarRecord(
        series_id=series_id,
        sidecar_path=logical_path,
        target_path=source_rec.logical_path,
        sha256=source_rec.sha256,
        dest_path=str(sidecar_dest),
        content_sha256=raw_sha256,
    )
    ctx.summary.sidecars_associated += 1
    record_scan_target(ctx, Path(source_rec.dest_path))


def zip_checkpoint_key(zip_path: Path) -> str:
    return str(zip_path.resolve())


def should_skip_zip(
    zip_path: Path,
    state: ImportState,
    config: ImportConfig,
) -> bool:
    if config.force_replay:
        return False
    checkpoint = state.completed_zips.get(zip_checkpoint_key(zip_path))
    if checkpoint is None or checkpoint.errors != 0:
        return False
    stat_res = zip_path.stat()
    return (
        checkpoint.size == stat_res.st_size
        and checkpoint.mtime_ns == stat_res.st_mtime_ns
    )


def collect_archive_entries(
    zf: zipfile.ZipFile,
    max_entries: int,
) -> tuple[list[tuple[zipfile.ZipInfo, str]], list[tuple[zipfile.ZipInfo, str]]]:
    entries = zf.infolist()
    if len(entries) > max_entries:
        raise ArchiveSecurityError("archive exceeds max_entries_per_zip")
    media_entries: list[tuple[zipfile.ZipInfo, str]] = []
    sidecar_entries: list[tuple[zipfile.ZipInfo, str]] = []
    for info in entries:
        if is_zip_symlink(info):
            continue
        logical_path = normalize_archive_path(info.filename)
        if logical_path is None:
            continue
        ext = Path(logical_path).suffix.lower()
        if ext == ".json":
            sidecar_entries.append((info, logical_path))
        elif ext in MEDIA_EXTENSIONS:
            media_entries.append((info, logical_path))
    return media_entries, sidecar_entries


def process_single_zip(
    zip_path: Path,
    config: ImportConfig,
    state: ImportState,
    summary: ImportSummary,
) -> None:
    if should_skip_zip(zip_path, state, config):
        summary.zips_skipped += 1
        return

    series_id = extract_series_id(zip_path)
    zip_stat = zip_path.stat()
    opened_stat: os.stat_result | None = None
    zip_errors = 0

    config.dest_root.mkdir(parents=True, exist_ok=True)
    dest_root_resolved = config.dest_root.resolve()
    pending_bytes = sum(
        len(p.content_json.encode("utf-8")) for p in state.pending_sidecars.values()
    )
    ctx = ImportContext(
        config=config,
        state=state,
        summary=summary,
        dest_root_resolved=dest_root_resolved,
        pending_sidecar_bytes=pending_bytes,
    )

    try:
        with zip_path.open("rb") as raw_handle:
            opened_stat = os.fstat(raw_handle.fileno())
            with zipfile.ZipFile(raw_handle, "r") as zf:
                media_entries, sidecar_entries = collect_archive_entries(
                    zf, config.max_entries_per_zip
                )
                budget_exhausted = False
                for info, logical_path in media_entries:
                    try:
                        process_media_entry(zf, info, series_id, logical_path, ctx)
                    except ArchiveBudgetExceededError as exc:
                        zip_errors += 1
                        summary.errors += 1
                        budget_exhausted = True
                        logger.warning(
                            "takeout import aborted archive on budget: %s",
                            type(exc).__name__,
                        )
                        break
                    except (OSError, zipfile.BadZipFile, ArchiveSecurityError) as exc:
                        zip_errors += 1
                        summary.errors += 1
                        logger.warning(
                            "takeout import skipped media entry: %s", type(exc).__name__
                        )

                if not budget_exhausted:
                    for info, logical_path in sidecar_entries:
                        try:
                            process_sidecar_entry(
                                zf, info, series_id, logical_path, ctx
                            )
                        except ArchiveBudgetExceededError as exc:
                            zip_errors += 1
                            summary.errors += 1
                            logger.warning(
                                "takeout import aborted archive on budget: %s",
                                type(exc).__name__,
                            )
                            break
                        except (
                            OSError,
                            zipfile.BadZipFile,
                            ArchiveSecurityError,
                        ) as exc:
                            zip_errors += 1
                            summary.errors += 1
                            logger.warning(
                                "takeout import skipped sidecar entry: %s",
                                type(exc).__name__,
                            )
    except (OSError, zipfile.BadZipFile, ArchiveSecurityError) as exc:
        zip_errors += 1
        summary.errors += 1
        logger.warning("takeout import rejected archive: %s", type(exc).__name__)

    checkpoint_key = zip_checkpoint_key(zip_path)
    state.completed_zips[checkpoint_key] = ZipCheckpoint(
        name=zip_path.name,
        size=zip_stat.st_size,
        mtime_ns=zip_stat.st_mtime_ns,
        errors=zip_errors,
        deleted=False,
    )
    summary.zips_processed += 1
    if not config.dry_run:
        save_state(config.state_file, state)

    if (
        zip_errors == 0
        and config.delete_processed_zips
        and not config.dry_run
        and opened_stat is not None
        and zip_path.suffix.lower() == ".zip"
        and not zip_path.is_symlink()
        and zip_path.is_file()
    ):
        cur_stat = zip_path.lstat()
        same_file = (
            not stat.S_ISLNK(cur_stat.st_mode)
            and cur_stat.st_dev == opened_stat.st_dev
            and cur_stat.st_ino == opened_stat.st_ino
            and cur_stat.st_size == opened_stat.st_size
            and cur_stat.st_mtime_ns == opened_stat.st_mtime_ns
        )
        if same_file:
            zip_path.unlink()
            state.completed_zips[checkpoint_key].deleted = True
            summary.zips_deleted += 1
            save_state(config.state_file, state)
        else:
            logger.warning(
                "takeout import skipped deleting modified archive: %s", zip_path.name
            )


def resolve_user_subdir(
    scan_root: Path,
    raw_subdir: str,
    *,
    allow_empty: bool = False,
    create: bool = False,
) -> Path:
    root_resolved = scan_root.resolve()
    cleaned = raw_subdir.strip().replace("\\", "/")
    if not cleaned:
        if not allow_empty:
            raise ArchiveSecurityError("subdirectory path must not be empty")
        return root_resolved
    if (
        cleaned.startswith("/")
        or "\x00" in cleaned
        or len(cleaned) > MAX_ARCHIVE_PATH_LEN
    ):
        raise ArchiveSecurityError("invalid subdirectory path")
    parts = [part for part in cleaned.split("/") if part and part != "."]
    if not parts:
        if not allow_empty:
            raise ArchiveSecurityError("subdirectory path must not be empty")
        return root_resolved
    if ":" in parts[0] or any(part == ".." for part in parts):
        raise ArchiveSecurityError("invalid subdirectory path")
    current = root_resolved
    for part in parts:
        current = current / part
        if current.is_symlink():
            raise ArchiveSecurityError("subdirectory symlink rejected")
        if current.exists() and not current.resolve().is_relative_to(root_resolved):
            raise ArchiveSecurityError("subdirectory escapes user scan directory")
    if create:
        current.mkdir(parents=True, exist_ok=True)
    resolved = current.resolve()
    if not resolved.is_relative_to(root_resolved):
        raise ArchiveSecurityError("subdirectory escapes user scan directory")
    return resolved


def discover_takeout_zips(source_dir: Path) -> list[Path]:
    if not source_dir.exists() or not source_dir.is_dir():
        return []
    return sorted(
        path
        for path in source_dir.iterdir()
        if path.is_file() and not path.is_symlink() and path.suffix.lower() == ".zip"
    )


def import_takeout_zips(
    zip_paths: list[Path],
    config: ImportConfig,
    *,
    on_zip_done: Callable[[int, int, Path, ImportSummary], None] | None = None,
    should_cancel: Callable[[], bool] | None = None,
) -> tuple[ImportSummary, ImportState]:
    with acquire_state_lock(config.state_file):
        state = load_state(config.state_file)
        summary = ImportSummary()
        ordered = sorted(zip_paths)
        total = len(ordered)
        for index, zip_path in enumerate(ordered, start=1):
            if should_cancel is not None and should_cancel():
                break
            process_single_zip(zip_path, config, state, summary)
            if on_zip_done is not None:
                on_zip_done(index, total, zip_path, summary)
        summary.sidecars_pending = len(state.pending_sidecars)
        logger.info(
            "takeout import finished: zips=%s skipped=%s added=%s dedup=%s sidecars=%s pending=%s conflicts=%s errors=%s",
            summary.zips_processed,
            summary.zips_skipped,
            summary.media_added,
            summary.media_deduplicated,
            summary.sidecars_associated,
            summary.sidecars_pending,
            summary.sidecar_conflicts,
            summary.errors,
        )
        return summary, state
