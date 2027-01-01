from __future__ import annotations

import json
import os
import tempfile
import zipfile
from pathlib import Path
from unittest import mock

from django.test import SimpleTestCase

import api.metadata.takeout_zip as tz
from api.metadata.takeout_zip import (
    ArchiveSecurityError,
    ImportConfig,
    ImportState,
    LayoutMode,
    discover_takeout_zips,
    extract_series_id,
    import_takeout_zips,
    load_state,
    normalize_archive_path,
    resolve_sidecar_target_path,
    resolve_user_subdir,
)

TINY_PNG_A = b"\x89PNG\r\n\x1a\nPAYLOAD_ALPHA_0001"
TINY_PNG_B = b"\x89PNG\r\n\x1a\nPAYLOAD_BRAVO_0002"
TINY_PNG_C = b"\x89PNG\r\n\x1a\nPAYLOAD_CHARLIE_0003"


def make_takeout_json(title: str, timestamp: int, description: str) -> bytes:
    payload = {
        "title": title,
        "description": description,
        "photoTakenTime": {"timestamp": str(timestamp)},
        "geoData": {"latitude": 37.7749, "longitude": -122.4194, "altitude": 10.0},
    }
    return json.dumps(payload).encode("utf-8")


def write_zip64(zip_path: Path, entries: dict[str, bytes]) -> Path:
    with zipfile.ZipFile(
        zip_path, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True
    ) as zf:
        for name, data in entries.items():
            zf.writestr(name, data)
    return zip_path


def build_cross_archive_zips(src_dir: Path) -> tuple[Path, Path]:
    zip_001 = write_zip64(
        src_dir / "takeout-20261229T000000Z-001.zip",
        {
            "Takeout/Google Photos/Photos from 2026/IMG_001.png": TINY_PNG_A,
            "Takeout/Google Photos/Photos from 2026/IMG_001.png.supplemental-metadata.json": make_takeout_json(
                "IMG_001.png", 1767000001, "Alpha in year folder"
            ),
            "Takeout/Google Photos/Photos from 2026/IMG_002.png": TINY_PNG_B,
            "Takeout/Google Photos/Other Folder/IMG_001.png": TINY_PNG_C,
        },
    )
    zip_002 = write_zip64(
        src_dir / "takeout-20261229T000000Z-002.zip",
        {
            "Takeout/Google Photos/Album Trip/VACATION_A.png": TINY_PNG_A,
            "Takeout/Google Photos/Album Trip/VACATION_A.png.supplemental-metadata.json": make_takeout_json(
                "VACATION_A.png", 1767000001, "Alpha in album"
            ),
            "Takeout/Google Photos/Photos from 2026/IMG_002.png.supplemental-metadata.json": make_takeout_json(
                "IMG_002.png", 1767000002, "Bravo delayed sidecar"
            ),
        },
    )
    return zip_001, zip_002


class TakeoutZipTests(SimpleTestCase):
    def assert_cross_archive_sidecar_contents(self, state: ImportState) -> None:
        self.assertEqual(len(state.payloads), 3)
        self.assertEqual(len(state.source_paths), 4)
        self.assertEqual(len(state.sidecars), 3)
        self.assertEqual(len(state.pending_sidecars), 0)
        self.assertEqual(len({rec.dest_path for rec in state.sidecars.values()}), 3)

        a_year_sidecar = state.sidecars[
            "takeout-20261229T000000Z::Takeout/Google Photos/Photos from 2026/IMG_001.png.supplemental-metadata.json"
        ]
        a_album_sidecar = state.sidecars[
            "takeout-20261229T000000Z::Takeout/Google Photos/Album Trip/VACATION_A.png.supplemental-metadata.json"
        ]
        b_sidecar = state.sidecars[
            "takeout-20261229T000000Z::Takeout/Google Photos/Photos from 2026/IMG_002.png.supplemental-metadata.json"
        ]
        self.assertEqual(
            json.loads(Path(a_year_sidecar.dest_path).read_text(encoding="utf-8"))[
                "description"
            ],
            "Alpha in year folder",
        )
        self.assertEqual(
            json.loads(Path(a_album_sidecar.dest_path).read_text(encoding="utf-8"))[
                "description"
            ],
            "Alpha in album",
        )
        self.assertEqual(
            json.loads(Path(b_sidecar.dest_path).read_text(encoding="utf-8"))[
                "description"
            ],
            "Bravo delayed sidecar",
        )
        self.assertNotEqual(a_year_sidecar.dest_path, a_album_sidecar.dest_path)

    def test_cross_archive_restart_replay_and_basename_collision(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            dest_dir = tmp_path / "library"
            state_file = tmp_path / "state.json"
            zip_001, zip_002 = build_cross_archive_zips(src_dir)
            config = ImportConfig(
                dest_root=dest_dir, state_file=state_file, layout="shard"
            )

            summary_1, state_1 = import_takeout_zips([zip_001], config)
            self.assertEqual(summary_1.zips_processed, 1)
            self.assertEqual(summary_1.media_added, 3)
            self.assertEqual(summary_1.media_deduplicated, 0)
            self.assertEqual(summary_1.sidecars_associated, 1)
            self.assertEqual(summary_1.errors, 0)
            self.assertEqual(len(state_1.payloads), 3)
            self.assertEqual(len(state_1.source_paths), 3)
            self.assertEqual(len(state_1.sidecars), 1)
            self.assertEqual(len(state_1.pending_scan_files), 3)

            reloaded_before_002 = load_state(state_file)
            self.assertEqual(len(reloaded_before_002.payloads), 3)
            self.assertEqual(len(reloaded_before_002.source_paths), 3)

            summary_2, state_2 = import_takeout_zips([zip_002], config)
            self.assertEqual(summary_2.zips_processed, 1)
            self.assertEqual(summary_2.media_added, 0)
            self.assertEqual(summary_2.media_deduplicated, 1)
            self.assertEqual(summary_2.sidecars_associated, 2)
            self.assertEqual(summary_2.sidecar_conflicts, 1)
            self.assertEqual(summary_2.errors, 0)
            self.assert_cross_archive_sidecar_contents(state_2)

            a_year = state_2.source_paths[
                "takeout-20261229T000000Z::Takeout/Google Photos/Photos from 2026/IMG_001.png"
            ]
            a_album = state_2.source_paths[
                "takeout-20261229T000000Z::Takeout/Google Photos/Album Trip/VACATION_A.png"
            ]
            c_other = state_2.source_paths[
                "takeout-20261229T000000Z::Takeout/Google Photos/Other Folder/IMG_001.png"
            ]
            self.assertEqual(a_year.sha256, a_album.sha256)
            self.assertEqual(a_year.dest_path, a_album.dest_path)
            self.assertNotEqual(c_other.sha256, a_year.sha256)
            self.assertNotEqual(c_other.dest_path, a_year.dest_path)

            state_before_replay = state_file.read_bytes()
            sidecar_bytes_before_replay = {
                key: Path(rec.dest_path).read_bytes()
                for key, rec in state_2.sidecars.items()
            }
            replay_config = ImportConfig(
                dest_root=dest_dir,
                state_file=state_file,
                layout="shard",
                force_replay=True,
            )
            summary_replay, state_replay = import_takeout_zips([zip_002], replay_config)
            self.assertEqual(summary_replay.errors, 0)
            self.assertEqual(summary_replay.media_added, 0)
            self.assertEqual(summary_replay.sidecars_associated, 0)
            self.assertEqual(summary_replay.sidecar_conflicts, 0)
            self.assert_cross_archive_sidecar_contents(state_replay)
            self.assertEqual(state_file.read_bytes(), state_before_replay)
            self.assertEqual(
                {
                    key: Path(rec.dest_path).read_bytes()
                    for key, rec in state_replay.sidecars.items()
                },
                sidecar_bytes_before_replay,
            )

    def test_differing_sidecars_preserved_in_reverse_order(self) -> None:
        layouts: tuple[LayoutMode, ...] = ("shard", "relative")
        for layout in layouts:
            with self.subTest(layout=layout), tempfile.TemporaryDirectory() as tmp:
                tmp_path = Path(tmp)
                src_dir = tmp_path / "takeout"
                src_dir.mkdir()
                dest_dir = tmp_path / "library"
                state_file = tmp_path / "state.json"
                zip_001, zip_002 = build_cross_archive_zips(src_dir)

                config = ImportConfig(
                    dest_root=dest_dir, state_file=state_file, layout=layout
                )
                summary_first, state_first = import_takeout_zips([zip_002], config)
                self.assertEqual(summary_first.media_added, 1)
                self.assertEqual(summary_first.sidecars_associated, 1)
                self.assertEqual(summary_first.sidecars_pending, 1)
                self.assertEqual(summary_first.sidecar_conflicts, 0)
                self.assertEqual(len(state_first.pending_sidecars), 1)

                summary_second, state_second = import_takeout_zips([zip_001], config)
                self.assertEqual(summary_second.media_added, 2)
                self.assertEqual(summary_second.media_deduplicated, 1)
                self.assertEqual(summary_second.sidecars_associated, 2)
                self.assertEqual(summary_second.sidecar_conflicts, 1)
                self.assertEqual(summary_second.sidecars_pending, 0)
                self.assert_cross_archive_sidecar_contents(state_second)

    def test_identical_sidecars_for_shared_payload_do_not_conflict(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            dest_dir = tmp_path / "library"
            state_file = tmp_path / "state.json"
            same_json = make_takeout_json(
                "IMG_001.png", 1767000001, "Identical description"
            )

            zip_001 = write_zip64(
                src_dir / "takeout-20261229T050000Z-001.zip",
                {
                    "Takeout/Google Photos/Photos from 2026/IMG_001.png": TINY_PNG_A,
                    "Takeout/Google Photos/Photos from 2026/IMG_001.png.json": same_json,
                },
            )
            zip_002 = write_zip64(
                src_dir / "takeout-20261229T050000Z-002.zip",
                {
                    "Takeout/Google Photos/Album Trip/COPY_001.png": TINY_PNG_A,
                    "Takeout/Google Photos/Album Trip/COPY_001.png.json": same_json,
                },
            )

            config = ImportConfig(
                dest_root=dest_dir, state_file=state_file, layout="shard"
            )
            summary, state = import_takeout_zips([zip_001, zip_002], config)
            self.assertEqual(summary.sidecar_conflicts, 0)
            self.assertEqual(summary.sidecars_associated, 2)
            self.assertEqual(len({rec.dest_path for rec in state.sidecars.values()}), 1)
            self.assertFalse((dest_dir / ".takeout_sidecars").exists())

    def test_sidecar_arriving_before_media_reconciles_after_restart(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            dest_dir = tmp_path / "library"
            state_file = tmp_path / "state.json"

            zip_001 = write_zip64(
                src_dir / "takeout-20261229T010000Z-001.zip",
                {
                    "Takeout/Google Photos/Photos from 2026/LATE.png.json": make_takeout_json(
                        "LATE.png", 1767000100, "Arrived early"
                    ),
                },
            )
            zip_002 = write_zip64(
                src_dir / "takeout-20261229T010000Z-002.zip",
                {
                    "Takeout/Google Photos/Photos from 2026/LATE.png": TINY_PNG_B,
                },
            )

            config = ImportConfig(
                dest_root=dest_dir, state_file=state_file, layout="relative"
            )
            summary_1, state_1 = import_takeout_zips([zip_001], config)
            self.assertEqual(summary_1.sidecars_pending, 1)
            self.assertEqual(len(state_1.pending_sidecars), 1)

            summary_2, state_2 = import_takeout_zips([zip_002], config)
            self.assertEqual(summary_2.media_added, 1)
            self.assertEqual(summary_2.sidecars_associated, 1)
            self.assertEqual(summary_2.sidecars_pending, 0)
            self.assertEqual(len(state_2.pending_sidecars), 0)
            self.assertEqual(len(state_2.sidecars), 1)
            dest_media = dest_dir / "Takeout/Google Photos/Photos from 2026/LATE.png"
            self.assertTrue(dest_media.exists())
            self.assertTrue(Path(f"{dest_media}.json").exists())

    def test_delete_processed_zips_respects_error_and_extension_guards(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            dest_dir = tmp_path / "library"
            state_file = tmp_path / "state.json"

            good_zip = write_zip64(
                src_dir / "takeout-20261229T020000Z-001.zip",
                {"Takeout/Google Photos/IMG_10.png": TINY_PNG_A},
            )
            bad_zip = src_dir / "takeout-20261229T020000Z-002.zip"
            bad_zip.write_bytes(b"not a valid zip archive")
            non_zip = src_dir / "notes.txt"
            non_zip.write_text("keep me", encoding="utf-8")

            config = ImportConfig(
                dest_root=dest_dir,
                state_file=state_file,
                delete_processed_zips=True,
            )
            summary, state = import_takeout_zips([good_zip, bad_zip], config)
            self.assertEqual(summary.zips_deleted, 1)
            self.assertEqual(summary.errors, 1)
            self.assertFalse(good_zip.exists())
            self.assertTrue(bad_zip.exists())
            self.assertTrue(non_zip.exists())
            self.assertTrue(state.completed_zips[str(good_zip.resolve())].deleted)
            self.assertFalse(state.completed_zips[str(bad_zip.resolve())].deleted)
            self.assertEqual(state.completed_zips[str(bad_zip.resolve())].errors, 1)

    def test_path_helpers_and_zip_slip_rejection(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            self.assertIsNone(normalize_archive_path("../escape.jpg"))
            self.assertIsNone(normalize_archive_path("Takeout/../../escape.jpg"))
            self.assertIsNone(normalize_archive_path("Takeout/dir/"))
            self.assertEqual(
                normalize_archive_path("Takeout\\Photos\\IMG.jpg"),
                "Takeout/Photos/IMG.jpg",
            )
            self.assertEqual(
                resolve_sidecar_target_path(
                    "Photos/IMG_1.jpg.supplemental-metadata.json"
                ),
                "Photos/IMG_1.jpg",
            )
            self.assertEqual(
                resolve_sidecar_target_path(
                    "Photos/IMG_1.jpg.supplemental-metada.json"
                ),
                "Photos/IMG_1.jpg",
            )
            self.assertEqual(
                resolve_sidecar_target_path("Photos/IMG_1.jpg(1).json"),
                "Photos/IMG_1(1).jpg",
            )
            self.assertIsNone(resolve_sidecar_target_path("Photos/metadata.json"))
            self.assertEqual(
                extract_series_id(Path("takeout-20261226T210939Z-1-001.zip")),
                "takeout-20261226T210939Z",
            )

            src_zip = write_zip64(
                tmp_path / "takeout-20261229T030000Z-001.zip",
                {
                    "../evil.png": TINY_PNG_A,
                    "Takeout/Google Photos/Album/metadata.json": b'{"title":"Album"}',
                },
            )
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
            )
            summary, state = import_takeout_zips([src_zip], config)
            self.assertEqual(summary.media_added, 0)
            self.assertEqual(summary.sidecars_associated, 0)
            self.assertEqual(len(state.payloads), 0)
            self.assertFalse((tmp_path / "evil.png").exists())

    def test_resolve_user_subdir_enforces_confinement_and_discovery(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            scan_root = tmp_path / "user_library"
            scan_root.mkdir()
            inbox = resolve_user_subdir(scan_root, "TakeoutInbox", create=True)
            self.assertEqual(inbox, (scan_root / "TakeoutInbox").resolve())
            self.assertEqual(
                resolve_user_subdir(scan_root, "", allow_empty=True),
                scan_root.resolve(),
            )

            for bad in (
                "",
                "/etc",
                "../escape",
                "sub/../../escape",
                "C:/Windows",
                "a\x00b",
            ):
                with self.assertRaises(ArchiveSecurityError):
                    resolve_user_subdir(scan_root, bad)

            outside = tmp_path / "outside"
            outside.mkdir()
            link = scan_root / "escape_link"
            link.symlink_to(outside, target_is_directory=True)
            with self.assertRaises(ArchiveSecurityError):
                resolve_user_subdir(scan_root, "escape_link")

            zip_a = write_zip64(inbox / "takeout-20261229T000000Z-001.zip", {})
            zip_b = write_zip64(inbox / "takeout-20261229T000000Z-002.zip", {})
            (inbox / "readme.txt").write_text("ignore", encoding="utf-8")
            discovered = discover_takeout_zips(inbox)
            self.assertEqual(discovered, [zip_a, zip_b])

    def test_import_takeout_zips_progress_and_cancellation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            zip_001, zip_002 = build_cross_archive_zips(src_dir)
            dest_dir = tmp_path / "library"
            state_file = tmp_path / "state.json"
            progress_calls: list[tuple[int, int, str]] = []

            config = ImportConfig(
                dest_root=dest_dir, state_file=state_file, layout="shard"
            )
            summary, state = import_takeout_zips(
                [zip_001, zip_002],
                config,
                on_zip_done=lambda cur, tot, zp, _s: progress_calls.append(
                    (cur, tot, zp.name)
                ),
                should_cancel=lambda: len(progress_calls) >= 1,
            )
            self.assertEqual(summary.zips_processed, 1)
            self.assertEqual(progress_calls, [(1, 2, zip_001.name)])
            self.assertEqual(len(state.completed_zips), 1)

    def test_delete_processed_zip_saves_checkpoint_before_unlink(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            zip_path = write_zip64(
                src_dir / "takeout-20261231T000000Z-001.zip",
                {"Takeout/Google Photos/Photos from 2026/a.jpg": b"jpeg-payload-a"},
            )
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                delete_processed_zips=True,
            )

            def fail_save(_path: Path, _state: object) -> None:
                raise OSError("disk full")

            with mock.patch.object(tz, "save_state", fail_save):
                with self.assertRaisesRegex(OSError, "disk full"):
                    import_takeout_zips([zip_path], config)
            self.assertTrue(zip_path.exists())

    def test_changed_archive_updates_source_path_record_and_sidecar(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            zip_path = src_dir / "takeout-20261231T000000Z-001.zip"
            sidecar_v1 = json.dumps(
                {
                    "title": "a.jpg",
                    "description": "v1",
                    "photoTakenTime": {"timestamp": "1735689600"},
                }
            ).encode("utf-8")
            sidecar_v2 = json.dumps(
                {
                    "title": "a.jpg",
                    "description": "v2",
                    "photoTakenTime": {"timestamp": "1735689601"},
                }
            ).encode("utf-8")
            write_zip64(
                zip_path,
                {
                    "Takeout/Google Photos/Photos from 2026/a.jpg": b"payload-version-1",
                    "Takeout/Google Photos/Photos from 2026/a.jpg.supplemental-metadata.json": sidecar_v1,
                },
            )
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                layout="shard",
            )
            _, state1 = import_takeout_zips([zip_path], config)
            rec1 = next(iter(state1.source_paths.values()))

            write_zip64(
                zip_path,
                {
                    "Takeout/Google Photos/Photos from 2026/a.jpg": b"payload-version-2-updated",
                    "Takeout/Google Photos/Photos from 2026/a.jpg.supplemental-metadata.json": sidecar_v2,
                },
            )
            _, state2 = import_takeout_zips([zip_path], config)
            rec2 = next(iter(state2.source_paths.values()))
            sidecar_rec = next(iter(state2.sidecars.values()))
            self.assertNotEqual(rec2.sha256, rec1.sha256)
            self.assertNotEqual(rec2.dest_path, rec1.dest_path)
            self.assertEqual(sidecar_rec.sha256, rec2.sha256)
            self.assertEqual(Path(sidecar_rec.dest_path).read_bytes(), sidecar_v2)

    def test_reconcile_pending_sidecar_decrements_pending_byte_budget(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            sidecar_a = json.dumps(
                {
                    "title": "a.jpg",
                    "description": "x" * 60,
                    "photoTakenTime": {"timestamp": "1735689600"},
                }
            ).encode("utf-8")
            sidecar_b = json.dumps(
                {
                    "title": "b.jpg",
                    "description": "y" * 60,
                    "photoTakenTime": {"timestamp": "1735689601"},
                }
            ).encode("utf-8")
            zip_1 = write_zip64(
                src_dir / "takeout-20261231T000000Z-001.zip",
                {
                    "Takeout/Google Photos/Photos from 2026/a.jpg.supplemental-metadata.json": sidecar_a,
                },
            )
            zip_2 = write_zip64(
                src_dir / "takeout-20261231T000000Z-002.zip",
                {
                    "Takeout/Google Photos/Photos from 2026/a.jpg": b"media-a-bytes",
                    "Takeout/Google Photos/Photos from 2026/b.jpg.supplemental-metadata.json": sidecar_b,
                },
            )
            budget = max(len(sidecar_a), len(sidecar_b)) + 16
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                max_pending_sidecar_bytes=budget,
            )
            summary, state = import_takeout_zips([zip_1, zip_2], config)
            self.assertEqual(summary.errors, 0)
            self.assertEqual(summary.sidecars_associated, 1)
            self.assertEqual(len(state.pending_sidecars), 1)

    def test_same_basename_zips_in_different_dirs_do_not_collide(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            dir_a = tmp_path / "batch_a"
            dir_b = tmp_path / "batch_b"
            dir_a.mkdir()
            dir_b.mkdir()
            zip_a = write_zip64(
                dir_a / "takeout-20261231T000000Z-001.zip",
                {"Takeout/Google Photos/Photos from 2026/a.jpg": b"aaaa-payload-1"},
            )
            zip_b = write_zip64(
                dir_b / "takeout-20261231T000000Z-001.zip",
                {"Takeout/Google Photos/Photos from 2026/b.jpg": b"bbbb-payload-2"},
            )
            stat_a = zip_a.stat()
            os.utime(zip_b, ns=(stat_a.st_atime_ns, stat_a.st_mtime_ns))
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
            )
            summary, state = import_takeout_zips([zip_a, zip_b], config)
            self.assertEqual(summary.zips_processed, 2)
            self.assertEqual(summary.zips_skipped, 0)
            self.assertEqual(summary.media_added, 2)
            self.assertEqual(len(state.completed_zips), 2)

    def test_truncated_filename_sidecar_matches_via_takeout_rules(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            long_name = "PXL_20230715_181512345.PORTRAIT.ORIGINAL-01.jpg"
            trunc_sidecar = f"{long_name[:46]}.json"
            zip_path = write_zip64(
                tmp_path / "takeout-20261231T010000Z-001.zip",
                {
                    f"Takeout/Google Photos/Photos from 2023/{long_name}": TINY_PNG_A,
                    f"Takeout/Google Photos/Photos from 2023/{trunc_sidecar}": make_takeout_json(
                        long_name, 1735689600, "Truncated sidecar"
                    ),
                },
            )
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                layout="shard",
            )
            summary, state = import_takeout_zips([zip_path], config)
            self.assertEqual(summary.errors, 0)
            self.assertEqual(summary.media_added, 1)
            self.assertEqual(summary.sidecars_associated, 1)
            self.assertEqual(len(state.pending_sidecars), 0)

    def test_missing_deduplicated_payload_restored_on_reimport(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            zip_1 = write_zip64(
                tmp_path / "takeout-20261231T020000Z-001.zip",
                {"Takeout/Google Photos/a.png": TINY_PNG_A},
            )
            zip_2 = write_zip64(
                tmp_path / "takeout-20261231T030000Z-001.zip",
                {"Takeout/Google Photos/a_copy.png": TINY_PNG_A},
            )
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                layout="shard",
            )
            _, state_1 = import_takeout_zips([zip_1], config)
            payload_path = Path(next(iter(state_1.payloads.values())).dest_path)
            payload_path.unlink()
            self.assertFalse(payload_path.exists())

            summary_2, _ = import_takeout_zips([zip_2], config)
            self.assertEqual(summary_2.media_added, 1)
            self.assertEqual(summary_2.media_deduplicated, 0)
            self.assertTrue(payload_path.is_file())
            self.assertEqual(payload_path.read_bytes(), TINY_PNG_A)

    def test_relative_layout_byte_mismatch_preserves_both_versions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            zip_1 = write_zip64(
                tmp_path / "takeout-20261231T040000Z-001.zip",
                {"Takeout/Google Photos/same.png": TINY_PNG_A},
            )
            zip_2 = write_zip64(
                tmp_path / "takeout-20271231T040000Z-001.zip",
                {"Takeout/Google Photos/same.png": TINY_PNG_B},
            )
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                layout="relative",
            )
            _, state_1 = import_takeout_zips([zip_1], config)
            _, state_2 = import_takeout_zips([zip_2], config)
            self.assertEqual(len(state_2.payloads), 2)
            paths = {Path(rec.dest_path) for rec in state_2.payloads.values()}
            self.assertEqual(len(paths), 2)
            contents = {p.read_bytes() for p in paths}
            self.assertEqual(contents, {TINY_PNG_A, TINY_PNG_B})
            self.assertEqual(len(state_1.payloads), 1)

    def test_updated_sidecar_replaces_stale_sidecar_on_replay(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            zip_path = tmp_path / "takeout-20261231T050000Z-001.zip"
            sidecar_v1 = make_takeout_json("a.png", 1735689600, "old caption")
            sidecar_v2 = make_takeout_json("a.png", 1735689601, "new caption")
            write_zip64(
                zip_path,
                {
                    "Takeout/Google Photos/a.png": TINY_PNG_A,
                    "Takeout/Google Photos/a.png.json": sidecar_v1,
                },
            )
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                layout="shard",
            )
            _, state_1 = import_takeout_zips([zip_path], config)
            state_1.pending_scan_files.clear()
            tz.save_state(config.state_file, state_1)

            write_zip64(
                zip_path,
                {
                    "Takeout/Google Photos/a.png": TINY_PNG_A,
                    "Takeout/Google Photos/a.png.json": sidecar_v2,
                },
            )
            replay_cfg = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                layout="shard",
                force_replay=True,
            )
            summary_2, state_2 = import_takeout_zips([zip_path], replay_cfg)
            self.assertEqual(summary_2.sidecars_associated, 1)
            sidecar_rec = next(iter(state_2.sidecars.values()))
            self.assertEqual(Path(sidecar_rec.dest_path).read_bytes(), sidecar_v2)
            self.assertEqual(len(state_2.pending_scan_files), 1)

    def test_multiple_distinct_pending_sidecars_retained_and_reconciled(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            zip_1 = write_zip64(
                tmp_path / "takeout-20261231T060000Z-001.zip",
                {
                    "Takeout/Google Photos/a.png.json": make_takeout_json(
                        "a.png", 1735689600, "primary sidecar"
                    ),
                    "Takeout/Google Photos/a.png.supplemental-metadata.json": make_takeout_json(
                        "a.png", 1735689601, "supplemental sidecar"
                    ),
                },
            )
            zip_2 = write_zip64(
                tmp_path / "takeout-20261231T060000Z-002.zip",
                {"Takeout/Google Photos/a.png": TINY_PNG_A},
            )
            config = ImportConfig(
                dest_root=tmp_path / "library",
                state_file=tmp_path / "state.json",
                layout="shard",
            )
            _, state_1 = import_takeout_zips([zip_1], config)
            self.assertEqual(len(state_1.pending_sidecars), 2)

            summary_2, state_2 = import_takeout_zips([zip_2], config)
            self.assertEqual(summary_2.media_added, 1)
            self.assertEqual(summary_2.sidecars_associated, 2)
            self.assertEqual(summary_2.sidecar_conflicts, 1)
            self.assertEqual(len(state_2.pending_sidecars), 0)
            self.assertEqual(len(state_2.sidecars), 2)
