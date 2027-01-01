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
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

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

MEDIA_EXTENSIONS: frozenset[str] = frozenset(
    {
        ".jpg",
        ".jpeg",
        ".png",
        ".gif",
        ".webp",
        ".bmp",
        ".tif",
        ".tiff",
        ".heic",
        ".heif",
        ".avif",
        ".dng",
        ".cr2",
        ".cr3",
        ".nef",
        ".arw",
        ".orf",
        ".rw2",
        ".raf",
        ".mp4",
        ".mov",
        ".m4v",
        ".avi",
        ".mkv",
        ".webm",
        ".3gp",
        ".mts",
        ".m2ts",
        ".mp",
    }
)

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


def resolve_sidecar_target_path(sidecar_path: str) -> str | None:
    if not sidecar_path.lower().endswith(".json"):
        return None
    directory, filename = (
        sidecar_path.rsplit("/", 1) if "/" in sidecar_path else ("", sidecar_path)
    )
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


def is_takeout_media_json(raw_bytes: bytes) -> bool:
    if not raw_bytes or len(raw_bytes) > TAKEOUT_JSON_MAX_BYTES:
        return False
    try:
        parsed = json.loads(raw_bytes.decode("utf-8"))
    except UnicodeDecodeError, json.JSONDecodeError, RecursionError:
        return False
    return isinstance(parsed, dict) and isinstance(parsed.get("photoTakenTime"), dict)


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
    )


def save_state(state_file: Path, state: ImportState) -> None:
    state_file.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "completed_zips": {k: vars(v) for k, v in state.completed_zips.items()},
        "payloads": {k: vars(v) for k, v in state.payloads.items()},
        "source_paths": {k: vars(v) for k, v in state.source_paths.items()},
        "sidecars": {k: vars(v) for k, v in state.sidecars.items()},
        "pending_sidecars": {k: vars(v) for k, v in state.pending_sidecars.items()},
    }
    serialized = json.dumps(payload, separators=(",", ":"))
    tmp_path = state_file.with_name(f"{state_file.name}.tmp.{os.getpid()}")
    with tmp_path.open("w", encoding="utf-8") as handle:
        handle.write(serialized)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp_path, state_file)


def ensure_parent_dir(dest: Path, created_dirs: set[Path] | None = None) -> None:
    parent = dest.parent
    if created_dirs is not None:
        if parent in created_dirs:
            return
        parent.mkdir(parents=True, exist_ok=True)
        created_dirs.add(parent)
        return
    parent.mkdir(parents=True, exist_ok=True)


def assert_safe_destination(dest: Path, dest_root_resolved: Path) -> None:
    if dest.is_symlink():
        raise ArchiveSecurityError("refusing to write through symlink destination")
    parent = dest.parent
    if parent.is_symlink():
        raise ArchiveSecurityError("refusing to write through symlink parent")
    resolved_parent = parent.resolve()
    if not resolved_parent.is_relative_to(dest_root_resolved):
        raise ArchiveSecurityError("destination escapes dest_root")


def atomic_write_bytes(
    dest: Path,
    data: bytes,
    *,
    fsync_file: bool = False,
    created_dirs: set[Path] | None = None,
    dest_root_resolved: Path | None = None,
) -> None:
    ensure_parent_dir(dest, created_dirs)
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
    ensure_parent_dir(dest, created_dirs)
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
    except OSError:
        if part.exists():
            part.unlink()
        raise


def compute_media_dest(
    config: ImportConfig,
    sha256: str,
    ext: str,
    logical_path: str,
) -> Path:
    if config.layout == "relative":
        return config.dest_root / logical_path
    shard = sha256[:3].upper()
    return config.dest_root / shard / f"{sha256}{ext}"


def check_decompression_limits(
    total: int,
    compress_size: int,
    ctx: ImportContext,
) -> None:
    if total > ctx.config.max_entry_bytes:
        raise ArchiveSecurityError("zip entry exceeds max_entry_bytes")
    if ctx.total_decompressed_bytes + total > ctx.config.max_total_bytes:
        raise ArchiveSecurityError("archive exceeds max_total_bytes")
    if (
        total >= RATIO_CHECK_MIN_BYTES
        and compress_size > 0
        and (total / compress_size) > ctx.config.max_compression_ratio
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
        ctx.total_decompressed_bytes += total
        if tmp_path is not None:
            return digest.hexdigest().upper(), total, None, tmp_path
        return digest.hexdigest().upper(), total, b"".join(mem_chunks), None
    except Exception:
        if tmp_file is not None:
            tmp_file.close()
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink()
        raise


def write_sidecar_for_payload(
    ctx: ImportContext,
    payload_dest: Path,
    scoped_sidecar: str,
    raw_bytes: bytes,
) -> tuple[Path, bool]:
    sidecar_dest = Path(f"{payload_dest}.json")
    if ctx.config.dry_run:
        return sidecar_dest, False
    if not sidecar_dest.exists():
        atomic_write_bytes(
            sidecar_dest,
            raw_bytes,
            fsync_file=ctx.config.fsync_files,
            created_dirs=ctx.created_dirs,
            dest_root_resolved=ctx.dest_root_resolved,
        )
        return sidecar_dest, False
    if sidecar_dest.read_bytes() == raw_bytes:
        return sidecar_dest, False
    alt_key = hashlib.sha256(scoped_sidecar.encode("utf-8")).hexdigest()[:16]
    alt_dest = ctx.config.dest_root / ".takeout_sidecars" / f"{alt_key}.json"
    if not alt_dest.exists():
        atomic_write_bytes(
            alt_dest,
            raw_bytes,
            fsync_file=ctx.config.fsync_files,
            created_dirs=ctx.created_dirs,
            dest_root_resolved=ctx.dest_root_resolved,
        )
    return alt_dest, True


def reconcile_pending_sidecar(
    ctx: ImportContext,
    scoped_target: str,
    source_rec: SourcePathRecord,
) -> None:
    pending = ctx.state.pending_sidecars.pop(scoped_target, None)
    if pending is None:
        return
    pending_bytes = pending.content_json.encode("utf-8")
    ctx.pending_sidecar_bytes = max(0, ctx.pending_sidecar_bytes - len(pending_bytes))
    scoped_sidecar = make_scoped_key(pending.series_id, pending.sidecar_path)
    if scoped_sidecar in ctx.state.sidecars:
        return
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
        target_path=pending.target_path,
        sha256=source_rec.sha256,
        dest_path=str(sidecar_dest),
    )
    ctx.summary.sidecars_associated += 1


def process_media_entry(
    zf: zipfile.ZipFile,
    info: zipfile.ZipInfo,
    series_id: str,
    logical_path: str,
    ctx: ImportContext,
) -> None:
    ext = Path(logical_path).suffix.lower()
    sha256, size, mem_bytes, tmp_path = stream_zip_entry(zf, info, ctx)
    try:
        if size == 0:
            return
        existing = ctx.state.payloads.get(sha256)
        if existing is not None:
            dest_path = Path(existing.dest_path)
            ctx.summary.media_deduplicated += 1
        else:
            dest_path = compute_media_dest(ctx.config, sha256, ext, logical_path)
            if not ctx.config.dry_run and not dest_path.exists():
                if mem_bytes is not None:
                    atomic_write_bytes(
                        dest_path,
                        mem_bytes,
                        fsync_file=ctx.config.fsync_files,
                        created_dirs=ctx.created_dirs,
                        dest_root_resolved=ctx.dest_root_resolved,
                    )
                elif tmp_path is not None:
                    atomic_move_temp_file(
                        tmp_path,
                        dest_path,
                        fsync_file=ctx.config.fsync_files,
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
            ctx.summary.imported_files.append(str(dest_path))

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
    scoped_sidecar = make_scoped_key(series_id, logical_path)
    if scoped_sidecar in ctx.state.sidecars:
        return
    with zf.open(info, "r") as stream:
        raw_bytes = stream.read(TAKEOUT_JSON_MAX_BYTES + 1)
    if len(raw_bytes) > TAKEOUT_JSON_MAX_BYTES:
        raise ArchiveSecurityError("sidecar json exceeds TAKEOUT_JSON_MAX_BYTES")
    if not is_takeout_media_json(raw_bytes):
        return
    scoped_target = make_scoped_key(series_id, target_path)
    source_rec = ctx.state.source_paths.get(scoped_target)
    if source_rec is None:
        if scoped_target not in ctx.state.pending_sidecars:
            if (
                len(ctx.state.pending_sidecars) >= ctx.config.max_pending_sidecars
                or ctx.pending_sidecar_bytes + len(raw_bytes)
                > ctx.config.max_pending_sidecar_bytes
            ):
                raise ArchiveSecurityError("pending sidecar limit exceeded")
            ctx.state.pending_sidecars[scoped_target] = PendingSidecar(
                series_id=series_id,
                sidecar_path=logical_path,
                target_path=target_path,
                content_json=raw_bytes.decode("utf-8"),
            )
            ctx.pending_sidecar_bytes += len(raw_bytes)
            ctx.summary.sidecars_pending += 1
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
        target_path=target_path,
        sha256=source_rec.sha256,
        dest_path=str(sidecar_dest),
    )
    ctx.summary.sidecars_associated += 1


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
    stat = zip_path.stat()
    return checkpoint.size == stat.st_size and checkpoint.mtime_ns == stat.st_mtime_ns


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
        with zipfile.ZipFile(zip_path, "r") as zf:
            media_entries, sidecar_entries = collect_archive_entries(
                zf, config.max_entries_per_zip
            )
            for info, logical_path in media_entries:
                try:
                    process_media_entry(zf, info, series_id, logical_path, ctx)
                except (OSError, zipfile.BadZipFile, ArchiveSecurityError) as exc:
                    zip_errors += 1
                    summary.errors += 1
                    logger.warning(
                        "takeout import skipped media entry: %s", type(exc).__name__
                    )

            for info, logical_path in sidecar_entries:
                try:
                    process_sidecar_entry(zf, info, series_id, logical_path, ctx)
                except (OSError, zipfile.BadZipFile, ArchiveSecurityError) as exc:
                    zip_errors += 1
                    summary.errors += 1
                    logger.warning(
                        "takeout import skipped sidecar entry: %s", type(exc).__name__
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
        and zip_path.suffix.lower() == ".zip"
        and not zip_path.is_symlink()
        and zip_path.is_file()
    ):
        zip_path.unlink()
        state.completed_zips[checkpoint_key].deleted = True
        summary.zips_deleted += 1
        save_state(config.state_file, state)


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
