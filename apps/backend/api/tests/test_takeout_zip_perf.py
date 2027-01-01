from __future__ import annotations

import cProfile
import io
import json
import os
import pstats
import tempfile
import tracemalloc
import zipfile
from pathlib import Path

from django.test import SimpleTestCase

from api.metadata.takeout_zip import (
    IN_MEMORY_LIMIT_BYTES,
    ImportConfig,
    import_takeout_zips,
)


def make_json_bytes(index: int) -> bytes:
    return json.dumps(
        {
            "title": f"IMG_{index:05d}.jpg",
            "description": f"Synthetic photo {index}",
            "photoTakenTime": {"timestamp": str(1767000000 + index)},
            "geoData": {"latitude": 37.7749, "longitude": -122.4194, "altitude": 5.0},
        }
    ).encode("utf-8")


def build_bulk_zip64(
    zip_path: Path,
    start_idx: int,
    count: int,
    payload_bytes: int,
) -> Path:
    with zipfile.ZipFile(
        zip_path, "w", compression=zipfile.ZIP_STORED, allowZip64=True
    ) as zf:
        for i in range(start_idx, start_idx + count):
            header = f"MEDIA-{i:08d}-".encode("ascii")
            body = header + (b"X" * max(0, payload_bytes - len(header)))
            media_name = f"Takeout/Google Photos/Photos from 2026/IMG_{i:05d}.jpg"
            sidecar_name = f"{media_name}.supplemental-metadata.json"
            zf.writestr(media_name, body)
            zf.writestr(sidecar_name, make_json_bytes(i))
    return zip_path


def build_large_video_zip64(zip_path: Path, size_bytes: int) -> Path:
    chunk = b"V" * (1024 * 1024)
    with zipfile.ZipFile(
        zip_path, "w", compression=zipfile.ZIP_STORED, allowZip64=True
    ) as zf:
        with zf.open(
            "Takeout/Google Photos/Photos from 2026/LARGE_CLIP.mp4",
            "w",
            force_zip64=True,
        ) as out:
            written = 0
            while written < size_bytes:
                to_write = min(len(chunk), size_bytes - written)
                out.write(chunk[:to_write])
                written += to_write
        zf.writestr(
            "Takeout/Google Photos/Photos from 2026/LARGE_CLIP.mp4.supplemental-metadata.json",
            make_json_bytes(99999),
        )
    return zip_path


class TakeoutZipPerfTests(SimpleTestCase):
    def test_large_spill_video_memory_bound_and_zero_temp_leaks(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            video_size = IN_MEMORY_LIMIT_BYTES + (8 * 1024 * 1024)
            src_zip = build_large_video_zip64(
                tmp_path / "takeout-20261229T100000Z-001.zip",
                video_size,
            )
            dest_dir = tmp_path / "library"
            state_file = tmp_path / "state.json"
            config = ImportConfig(
                dest_root=dest_dir, state_file=state_file, layout="shard"
            )

            temp_root = Path(tempfile.gettempdir())
            before_temps = set(temp_root.glob("lp_takeout_*.tmp"))

            tracemalloc.start()
            summary, state = import_takeout_zips([src_zip], config)
            _, peak_bytes = tracemalloc.get_traced_memory()
            tracemalloc.stop()

            after_temps = set(temp_root.glob("lp_takeout_*.tmp"))
            self.assertEqual(after_temps, before_temps)
            self.assertEqual(summary.media_added, 1)
            self.assertEqual(summary.sidecars_associated, 1)
            self.assertEqual(summary.errors, 0)
            self.assertEqual(
                sum(rec.size for rec in state.payloads.values()), video_size
            )
            self.assertEqual(len(state.payloads), 1)
            self.assertLess(peak_bytes, 8 * 1024 * 1024)

            dedup_zip = tmp_path / "takeout-20261229T110000Z-001.zip"
            os.link(src_zip, dedup_zip)
            tracemalloc.start()
            dedup_summary, _ = import_takeout_zips([dedup_zip], config)
            _, dedup_peak_bytes = tracemalloc.get_traced_memory()
            tracemalloc.stop()

            self.assertEqual(dedup_summary.media_added, 0)
            self.assertEqual(dedup_summary.media_deduplicated, 1)
            self.assertLess(dedup_peak_bytes, 8 * 1024 * 1024)

    def test_bulk_multi_part_throughput_dedup_and_replay_bounds(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src_dir = tmp_path / "takeout"
            src_dir.mkdir()
            dest_dir = tmp_path / "library"
            state_file = tmp_path / "state.json"

            part_count = 4
            items_per_part = 250
            total_media = part_count * items_per_part
            payload_size = 4096
            zips = [
                build_bulk_zip64(
                    src_dir / f"takeout-20261229T120000Z-{idx + 1:03d}.zip",
                    idx * items_per_part,
                    items_per_part,
                    payload_size,
                )
                for idx in range(part_count)
            ]

            config = ImportConfig(
                dest_root=dest_dir, state_file=state_file, layout="shard"
            )

            profiler = cProfile.Profile()
            tracemalloc.start()
            profiler.enable()
            initial_summary, initial_state = import_takeout_zips(zips, config)
            profiler.disable()
            _, initial_peak = tracemalloc.get_traced_memory()
            tracemalloc.stop()

            self.assertEqual(initial_summary.zips_processed, part_count)
            self.assertEqual(initial_summary.media_added, total_media)
            self.assertEqual(initial_summary.sidecars_associated, total_media)
            self.assertEqual(initial_summary.errors, 0)
            self.assertEqual(
                sum(rec.size for rec in initial_state.payloads.values()),
                total_media * payload_size,
            )
            self.assertEqual(len(initial_state.payloads), total_media)
            self.assertLess(initial_peak, 32 * 1024 * 1024)

            stats_buf = io.StringIO()
            pstats.Stats(profiler, stream=stats_buf).sort_stats(
                "cumulative"
            ).print_stats(10)
            self.assertIn("import_takeout_zips", stats_buf.getvalue())

            skip_summary, _ = import_takeout_zips(zips, config)
            self.assertEqual(skip_summary.zips_skipped, part_count)
            self.assertEqual(skip_summary.zips_processed, 0)

            annual_zips = [
                src_dir / f"takeout-20271229T120000Z-{idx + 1:03d}.zip"
                for idx in range(part_count)
            ]
            for src_z, annual_z in zip(zips, annual_zips, strict=True):
                os.link(src_z, annual_z)

            tracemalloc.start()
            dedup_summary, dedup_state = import_takeout_zips(annual_zips, config)
            _, dedup_peak = tracemalloc.get_traced_memory()
            tracemalloc.stop()

            self.assertEqual(dedup_summary.media_added, 0)
            self.assertEqual(dedup_summary.media_deduplicated, total_media)
            self.assertEqual(dedup_summary.errors, 0)
            self.assertEqual(len(dedup_state.payloads), total_media)
            self.assertLess(dedup_peak, 32 * 1024 * 1024)
