from __future__ import annotations

import json
import os
import stat
import tempfile
import tracemalloc
import zipfile
from pathlib import Path
from unittest import mock

from django.test import SimpleTestCase

import api.metadata.takeout_zip as tz
from api.metadata.takeout_zip import (
    TAKEOUT_JSON_MAX_BYTES,
    ArchiveSecurityError,
    ImportConfig,
    ImportState,
    import_takeout_zips,
    is_takeout_media_json,
    load_state,
    normalize_archive_path,
    resolve_user_subdir,
    save_state,
)

SAFE_PNG = b"\x89PNG\r\n\x1a\nSAFE_PAYLOAD"


class TakeoutZipSecurityTests(SimpleTestCase):
    def test_zip_bomb_compression_ratio_and_max_entry_blocked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            bomb_zip = tmp_path / "takeout-20261229T200000Z-001.zip"
            with zipfile.ZipFile(
                bomb_zip, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True
            ) as zf:
                with zf.open(
                    "Takeout/Google Photos/BOMB.mp4", "w", force_zip64=True
                ) as out:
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

            self.assertEqual(summary.media_added, 0)
            self.assertEqual(summary.errors, 1)
            self.assertEqual(len(state.payloads), 0)
            self.assertLess(peak_bytes, 16 * 1024 * 1024)

            size_capped_config = ImportConfig(
                dest_root=tmp_path / "library_cap",
                state_file=tmp_path / "state_cap.json",
                max_entry_bytes=2 * 1024 * 1024,
                max_compression_ratio=100000.0,
            )
            summary_cap, state_cap = import_takeout_zips([bomb_zip], size_capped_config)
            self.assertEqual(summary_cap.media_added, 0)
            self.assertEqual(summary_cap.errors, 1)
            self.assertEqual(len(state_cap.payloads), 0)

    def test_zip_symlink_drive_letter_nul_and_dest_symlink_escape_blocked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            self.assertIsNone(normalize_archive_path("C:/Windows/win.ini"))
            self.assertIsNone(normalize_archive_path("C:evil.jpg"))
            self.assertIsNone(normalize_archive_path("Takeout/bad\x00name.jpg"))
            self.assertIsNone(normalize_archive_path("a" * 2000 + ".jpg"))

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
            self.assertEqual(summary.media_added, 1)
            self.assertEqual(summary.errors, 0)
            self.assertEqual(len(state.payloads), 1)
            self.assertFalse((dest_root / "Takeout/Google Photos/LINK.png").exists())

            outside = tmp_path / "outside"
            outside.mkdir()
            escaped_dest = tmp_path / "library_escape"
            (escaped_dest / "Takeout").mkdir(parents=True)
            os.symlink(outside, escaped_dest / "Takeout/Google Photos")

            escape_zip = tmp_path / "takeout-20261229T200200Z-001.zip"
            with zipfile.ZipFile(escape_zip, "w", compression=zipfile.ZIP_STORED) as zf:
                zf.writestr("Takeout/Google Photos/nested/ESCAPED.png", SAFE_PNG)

            escape_cfg = ImportConfig(
                dest_root=escaped_dest,
                state_file=tmp_path / "state_escape.json",
                layout="relative",
            )
            esc_summary, esc_state = import_takeout_zips([escape_zip], escape_cfg)
            self.assertEqual(esc_summary.media_added, 0)
            self.assertEqual(esc_summary.errors, 1)
            self.assertEqual(len(esc_state.payloads), 0)
            self.assertFalse((outside / "nested").exists())

    def test_preexisting_destination_symlink_rejected_before_exists_check(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            outside_file = tmp_path / "secret.png"
            outside_file.write_bytes(b"outside-secret")
            dest_root = tmp_path / "library"
            (dest_root / "Takeout/Google Photos").mkdir(parents=True)
            os.symlink(outside_file, dest_root / "Takeout/Google Photos/photo.png")

            src_zip = tmp_path / "takeout-20261229T200250Z-001.zip"
            with zipfile.ZipFile(src_zip, "w", compression=zipfile.ZIP_STORED) as zf:
                zf.writestr("Takeout/Google Photos/photo.png", SAFE_PNG)

            cfg = ImportConfig(
                dest_root=dest_root,
                state_file=tmp_path / "state.json",
                layout="relative",
            )
            summary, state = import_takeout_zips([src_zip], cfg)
            self.assertEqual(summary.media_added, 0)
            self.assertEqual(summary.errors, 1)
            self.assertEqual(len(state.payloads), 0)

    def test_entry_count_flood_and_pending_sidecar_bombed_state_blocked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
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
            self.assertEqual(flood_summary.media_added, 0)
            self.assertEqual(flood_summary.errors, 1)
            self.assertEqual(len(flood_state.payloads), 0)

            sidecar_zip = tmp_path / "takeout-20261229T200400Z-001.zip"
            valid_json = json.dumps(
                {"photoTakenTime": {"timestamp": "1767000000"}}
            ).encode("utf-8")
            with zipfile.ZipFile(
                sidecar_zip, "w", compression=zipfile.ZIP_STORED
            ) as zf:
                for i in range(5):
                    zf.writestr(
                        f"Takeout/Google Photos/ORPHAN_{i}.png.json", valid_json
                    )

            sidecar_cfg = ImportConfig(
                dest_root=tmp_path / "library_sc",
                state_file=tmp_path / "state_sc.json",
                max_pending_sidecars=2,
            )
            sc_summary, sc_state = import_takeout_zips([sidecar_zip], sidecar_cfg)
            self.assertEqual(len(sc_state.pending_sidecars), 2)
            self.assertEqual(sc_summary.errors, 3)

    def test_total_decompressed_budget_charged_across_failed_entries(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            budget_zip = tmp_path / "takeout-20261229T200450Z-001.zip"
            with zipfile.ZipFile(budget_zip, "w", compression=zipfile.ZIP_STORED) as zf:
                for i in range(5):
                    zf.writestr(
                        f"Takeout/Google Photos/BIG_{i}.png",
                        f"ITEM-{i}-".encode("ascii") + (b"A" * 1024),
                    )

            cfg = ImportConfig(
                dest_root=tmp_path / "library_budget",
                state_file=tmp_path / "state_budget.json",
                max_entry_bytes=2048,
                max_total_bytes=2500,
            )
            summary, state = import_takeout_zips([budget_zip], cfg)
            self.assertEqual(summary.media_added, 2)
            self.assertEqual(summary.errors, 1)
            self.assertEqual(len(state.payloads), 2)

    def test_deep_json_recursion_and_symlink_zip_deletion_blocked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            deep_json = (b'{"a":' * 2000) + b"1" + (b"}" * 2000)
            self.assertFalse(is_takeout_media_json(deep_json))
            self.assertFalse(is_takeout_media_json(b" " * (TAKEOUT_JSON_MAX_BYTES + 1)))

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
            self.assertEqual(summary.zips_deleted, 0)
            self.assertTrue(real_zip.exists())
            self.assertTrue(link_zip.is_symlink())
            self.assertFalse(state.completed_zips[str(link_zip.resolve())].deleted)

    def test_intermediate_symlink_mkdir_and_state_file_guards(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            scan_root = tmp_path / "scan"
            scan_root.mkdir()
            outside = tmp_path / "outside"
            outside.mkdir()
            os.symlink(outside, scan_root / "pivot")

            with self.assertRaises(ArchiveSecurityError):
                resolve_user_subdir(scan_root, "pivot/nested/dir", create=True)
            self.assertFalse((outside / "nested").exists())

            real_state = tmp_path / "real_state.json"
            real_state.write_text("{}", encoding="utf-8")
            link_state = scan_root / ".takeout_import_state.json"
            os.symlink(real_state, link_state)
            with self.assertRaises(ArchiveSecurityError):
                load_state(link_state)

            oversized_state_file = tmp_path / "oversized.json"
            with mock.patch.object(tz, "MAX_STATE_FILE_BYTES", 16):
                with self.assertRaises(ArchiveSecurityError):
                    save_state(oversized_state_file, ImportState())
            self.assertFalse(oversized_state_file.exists())
