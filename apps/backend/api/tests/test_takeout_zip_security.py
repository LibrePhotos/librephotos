from __future__ import annotations

import json
import os
import stat
import tracemalloc
import zipfile
from pathlib import Path

import pytest

from api.metadata.takeout_zip import (
    TAKEOUT_JSON_MAX_BYTES,
    ArchiveSecurityError,
    ImportConfig,
    import_takeout_zips,
    is_takeout_media_json,
    load_state,
    normalize_archive_path,
    resolve_user_subdir,
)

SAFE_PNG = b"\x89PNG\r\n\x1a\nSAFE_PAYLOAD"


def test_zip_bomb_compression_ratio_and_max_entry_blocked(tmp_path: Path) -> None:
    bomb_zip = tmp_path / "takeout-20261229T200000Z-001.zip"
    with zipfile.ZipFile(
        bomb_zip, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True
    ) as zf:
        with zf.open("Takeout/Google Photos/BOMB.mp4", "w", force_zip64=True) as out:
            zeros = b"\x00" * (1024 * 1024)
            for _ in range(16):
                out.write(zeros)

    config = ImportConfig(
        dest_root=tmp_path / "library",
        state_file=tmp_path / "state.json",
        max_compression_ratio=50.0,
    )
    tracemalloc.start()
    summary, state = import_takeout_zips([bomb_zip], config)
    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    assert summary.media_added == 0
    assert summary.errors == 1
    assert len(state.payloads) == 0
    assert peak_bytes < 16 * 1024 * 1024

    size_capped_config = ImportConfig(
        dest_root=tmp_path / "library_cap",
        state_file=tmp_path / "state_cap.json",
        max_entry_bytes=2 * 1024 * 1024,
        max_compression_ratio=100000.0,
    )
    summary_cap, state_cap = import_takeout_zips([bomb_zip], size_capped_config)
    assert summary_cap.media_added == 0
    assert summary_cap.errors == 1
    assert len(state_cap.payloads) == 0


def test_zip_symlink_drive_letter_nul_and_dest_symlink_escape_blocked(
    tmp_path: Path,
) -> None:
    assert normalize_archive_path("C:/Windows/win.ini") is None
    assert normalize_archive_path("C:evil.jpg") is None
    assert normalize_archive_path("Takeout/bad\x00name.jpg") is None
    assert normalize_archive_path("a" * 2000 + ".jpg") is None

    evil_zip = tmp_path / "takeout-20261229T200100Z-001.zip"
    with zipfile.ZipFile(evil_zip, "w", compression=zipfile.ZIP_STORED) as zf:
        sym_info = zipfile.ZipInfo("Takeout/Google Photos/LINK.png")
        sym_info.create_system = 3
        sym_info.external_attr = (stat.S_IFLNK | 0o777) << 16
        zf.writestr(sym_info, "/etc/passwd")
        zf.writestr("Takeout/Google Photos/REAL.png", SAFE_PNG)

    dest_root = tmp_path / "library"
    config = ImportConfig(
        dest_root=dest_root,
        state_file=tmp_path / "state.json",
        layout="relative",
    )
    summary, state = import_takeout_zips([evil_zip], config)
    assert summary.media_added == 1
    assert summary.errors == 0
    assert len(state.payloads) == 1
    assert not (dest_root / "Takeout/Google Photos/LINK.png").exists()

    outside = tmp_path / "outside"
    outside.mkdir()
    escaped_dest = tmp_path / "library_escape"
    (escaped_dest / "Takeout").mkdir(parents=True)
    os.symlink(outside, escaped_dest / "Takeout/Google Photos")

    escape_zip = tmp_path / "takeout-20261229T200200Z-001.zip"
    with zipfile.ZipFile(escape_zip, "w", compression=zipfile.ZIP_STORED) as zf:
        zf.writestr("Takeout/Google Photos/ESCAPED.png", SAFE_PNG)

    escape_cfg = ImportConfig(
        dest_root=escaped_dest,
        state_file=tmp_path / "state_escape.json",
        layout="relative",
    )
    esc_summary, esc_state = import_takeout_zips([escape_zip], escape_cfg)
    assert esc_summary.media_added == 0
    assert esc_summary.errors == 1
    assert len(esc_state.payloads) == 0
    assert not (outside / "ESCAPED.png").exists()


def test_entry_count_flood_and_pending_sidecar_bombed_state_blocked(
    tmp_path: Path,
) -> None:
    flood_zip = tmp_path / "takeout-20261229T200300Z-001.zip"
    with zipfile.ZipFile(flood_zip, "w", compression=zipfile.ZIP_STORED) as zf:
        for i in range(10):
            zf.writestr(f"Takeout/Google Photos/IMG_{i}.png", SAFE_PNG)

    flood_cfg = ImportConfig(
        dest_root=tmp_path / "library_flood",
        state_file=tmp_path / "state_flood.json",
        max_entries_per_zip=5,
    )
    flood_summary, flood_state = import_takeout_zips([flood_zip], flood_cfg)
    assert flood_summary.media_added == 0
    assert flood_summary.errors == 1
    assert len(flood_state.payloads) == 0

    sidecar_zip = tmp_path / "takeout-20261229T200400Z-001.zip"
    valid_json = json.dumps({"photoTakenTime": {"timestamp": "1767000000"}}).encode(
        "utf-8"
    )
    with zipfile.ZipFile(sidecar_zip, "w", compression=zipfile.ZIP_STORED) as zf:
        for i in range(5):
            zf.writestr(f"Takeout/Google Photos/ORPHAN_{i}.png.json", valid_json)

    sidecar_cfg = ImportConfig(
        dest_root=tmp_path / "library_sc",
        state_file=tmp_path / "state_sc.json",
        max_pending_sidecars=2,
    )
    sc_summary, sc_state = import_takeout_zips([sidecar_zip], sidecar_cfg)
    assert len(sc_state.pending_sidecars) == 2
    assert sc_summary.errors == 3


def test_deep_json_recursion_and_symlink_zip_deletion_blocked(tmp_path: Path) -> None:
    deep_json = (b'{"a":' * 2000) + b"1" + (b"}" * 2000)
    assert is_takeout_media_json(deep_json) is False
    assert is_takeout_media_json(b" " * (TAKEOUT_JSON_MAX_BYTES + 1)) is False

    real_zip = tmp_path / "precious.zip"
    with zipfile.ZipFile(real_zip, "w", compression=zipfile.ZIP_STORED) as zf:
        zf.writestr("Takeout/Google Photos/IMG_1.png", SAFE_PNG)

    link_zip = tmp_path / "takeout-20261229T200500Z-001.zip"
    os.symlink(real_zip, link_zip)

    cfg = ImportConfig(
        dest_root=tmp_path / "library_sym",
        state_file=tmp_path / "state_sym.json",
        delete_processed_zips=True,
    )
    summary, state = import_takeout_zips([link_zip], cfg)
    assert summary.zips_deleted == 0
    assert real_zip.exists()
    assert link_zip.is_symlink()
    assert state.completed_zips[link_zip.name].deleted is False


def test_intermediate_symlink_mkdir_and_state_file_guards(tmp_path: Path) -> None:
    scan_root = tmp_path / "scan"
    scan_root.mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    os.symlink(outside, scan_root / "pivot")

    with pytest.raises(ArchiveSecurityError):
        resolve_user_subdir(scan_root, "pivot/nested/dir", create=True)
    assert not (outside / "nested").exists()

    real_state = tmp_path / "real_state.json"
    real_state.write_text("{}", encoding="utf-8")
    link_state = scan_root / ".takeout_import_state.json"
    os.symlink(real_state, link_state)
    with pytest.raises(ArchiveSecurityError):
        load_state(link_state)
