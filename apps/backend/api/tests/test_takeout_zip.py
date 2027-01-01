from __future__ import annotations

import json
import os
import zipfile
from pathlib import Path

import pytest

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


def assert_cross_archive_sidecar_contents(state: ImportState) -> None:
    assert len(state.payloads) == 3
    assert len(state.source_paths) == 4
    assert len(state.sidecars) == 3
    assert len(state.pending_sidecars) == 0
    assert len({rec.dest_path for rec in state.sidecars.values()}) == 3

    a_year_sidecar = state.sidecars[
        "takeout-20261229T000000Z::Takeout/Google Photos/Photos from 2026/IMG_001.png.supplemental-metadata.json"
    ]
    a_album_sidecar = state.sidecars[
        "takeout-20261229T000000Z::Takeout/Google Photos/Album Trip/VACATION_A.png.supplemental-metadata.json"
    ]
    b_sidecar = state.sidecars[
        "takeout-20261229T000000Z::Takeout/Google Photos/Photos from 2026/IMG_002.png.supplemental-metadata.json"
    ]
    assert (
        json.loads(Path(a_year_sidecar.dest_path).read_text(encoding="utf-8"))[
            "description"
        ]
        == "Alpha in year folder"
    )
    assert (
        json.loads(Path(a_album_sidecar.dest_path).read_text(encoding="utf-8"))[
            "description"
        ]
        == "Alpha in album"
    )
    assert (
        json.loads(Path(b_sidecar.dest_path).read_text(encoding="utf-8"))["description"]
        == "Bravo delayed sidecar"
    )
    assert a_year_sidecar.dest_path != a_album_sidecar.dest_path


def test_cross_archive_restart_replay_and_basename_collision(tmp_path: Path) -> None:
    src_dir = tmp_path / "takeout"
    src_dir.mkdir()
    dest_dir = tmp_path / "library"
    state_file = tmp_path / "state.json"
    zip_001, zip_002 = build_cross_archive_zips(src_dir)
    config = ImportConfig(dest_root=dest_dir, state_file=state_file, layout="shard")

    summary_1, state_1 = import_takeout_zips([zip_001], config)
    assert summary_1.zips_processed == 1
    assert summary_1.media_added == 3
    assert summary_1.media_deduplicated == 0
    assert summary_1.sidecars_associated == 1
    assert summary_1.errors == 0
    assert len(state_1.payloads) == 3
    assert len(state_1.source_paths) == 3
    assert len(state_1.sidecars) == 1

    reloaded_before_002 = load_state(state_file)
    assert len(reloaded_before_002.payloads) == 3
    assert len(reloaded_before_002.source_paths) == 3

    summary_2, state_2 = import_takeout_zips([zip_002], config)
    assert summary_2.zips_processed == 1
    assert summary_2.media_added == 0
    assert summary_2.media_deduplicated == 1
    assert summary_2.sidecars_associated == 2
    assert summary_2.sidecar_conflicts == 1
    assert summary_2.errors == 0
    assert_cross_archive_sidecar_contents(state_2)

    a_year = state_2.source_paths[
        "takeout-20261229T000000Z::Takeout/Google Photos/Photos from 2026/IMG_001.png"
    ]
    a_album = state_2.source_paths[
        "takeout-20261229T000000Z::Takeout/Google Photos/Album Trip/VACATION_A.png"
    ]
    c_other = state_2.source_paths[
        "takeout-20261229T000000Z::Takeout/Google Photos/Other Folder/IMG_001.png"
    ]
    assert a_year.sha256 == a_album.sha256
    assert a_year.dest_path == a_album.dest_path
    assert c_other.sha256 != a_year.sha256
    assert c_other.dest_path != a_year.dest_path

    state_before_replay = state_file.read_bytes()
    sidecar_bytes_before_replay = {
        key: Path(rec.dest_path).read_bytes() for key, rec in state_2.sidecars.items()
    }
    replay_config = ImportConfig(
        dest_root=dest_dir,
        state_file=state_file,
        layout="shard",
        force_replay=True,
    )
    summary_replay, state_replay = import_takeout_zips([zip_002], replay_config)
    assert summary_replay.errors == 0
    assert summary_replay.media_added == 0
    assert summary_replay.sidecars_associated == 0
    assert summary_replay.sidecar_conflicts == 0
    assert_cross_archive_sidecar_contents(state_replay)
    assert state_file.read_bytes() == state_before_replay
    assert {
        key: Path(rec.dest_path).read_bytes()
        for key, rec in state_replay.sidecars.items()
    } == sidecar_bytes_before_replay


@pytest.mark.parametrize("layout", ["shard", "relative"])
def test_differing_sidecars_preserved_in_reverse_order(
    tmp_path: Path, layout: LayoutMode
) -> None:
    src_dir = tmp_path / "takeout"
    src_dir.mkdir()
    dest_dir = tmp_path / "library"
    state_file = tmp_path / "state.json"
    zip_001, zip_002 = build_cross_archive_zips(src_dir)

    config = ImportConfig(dest_root=dest_dir, state_file=state_file, layout=layout)
    summary_first, state_first = import_takeout_zips([zip_002], config)
    assert summary_first.media_added == 1
    assert summary_first.sidecars_associated == 1
    assert summary_first.sidecars_pending == 1
    assert summary_first.sidecar_conflicts == 0
    assert len(state_first.pending_sidecars) == 1

    summary_second, state_second = import_takeout_zips([zip_001], config)
    assert summary_second.media_added == 2
    assert summary_second.media_deduplicated == 1
    assert summary_second.sidecars_associated == 2
    assert summary_second.sidecar_conflicts == 1
    assert summary_second.sidecars_pending == 0
    assert_cross_archive_sidecar_contents(state_second)


def test_identical_sidecars_for_shared_payload_do_not_conflict(tmp_path: Path) -> None:
    src_dir = tmp_path / "takeout"
    src_dir.mkdir()
    dest_dir = tmp_path / "library"
    state_file = tmp_path / "state.json"
    same_json = make_takeout_json("IMG_001.png", 1767000001, "Identical description")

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

    config = ImportConfig(dest_root=dest_dir, state_file=state_file, layout="shard")
    summary, state = import_takeout_zips([zip_001, zip_002], config)
    assert summary.sidecar_conflicts == 0
    assert summary.sidecars_associated == 2
    assert len({rec.dest_path for rec in state.sidecars.values()}) == 1
    assert not (dest_dir / ".takeout_sidecars").exists()


def test_sidecar_arriving_before_media_reconciles_after_restart(tmp_path: Path) -> None:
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

    config = ImportConfig(dest_root=dest_dir, state_file=state_file, layout="relative")
    summary_1, state_1 = import_takeout_zips([zip_001], config)
    assert summary_1.sidecars_pending == 1
    assert len(state_1.pending_sidecars) == 1

    summary_2, state_2 = import_takeout_zips([zip_002], config)
    assert summary_2.media_added == 1
    assert summary_2.sidecars_associated == 1
    assert summary_2.sidecars_pending == 0
    assert len(state_2.pending_sidecars) == 0
    assert len(state_2.sidecars) == 1
    dest_media = dest_dir / "Takeout/Google Photos/Photos from 2026/LATE.png"
    assert dest_media.exists()
    assert Path(f"{dest_media}.json").exists()


def test_delete_processed_zips_respects_error_and_extension_guards(
    tmp_path: Path,
) -> None:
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
    assert summary.zips_deleted == 1
    assert summary.errors == 1
    assert not good_zip.exists()
    assert bad_zip.exists()
    assert non_zip.exists()
    assert state.completed_zips[str(good_zip.resolve())].deleted is True
    assert state.completed_zips[str(bad_zip.resolve())].deleted is False
    assert state.completed_zips[str(bad_zip.resolve())].errors == 1


def test_path_helpers_and_zip_slip_rejection(tmp_path: Path) -> None:
    assert normalize_archive_path("../escape.jpg") is None
    assert normalize_archive_path("Takeout/../../escape.jpg") is None
    assert normalize_archive_path("Takeout/dir/") is None
    assert (
        normalize_archive_path("Takeout\\Photos\\IMG.jpg") == "Takeout/Photos/IMG.jpg"
    )
    assert (
        resolve_sidecar_target_path("Photos/IMG_1.jpg.supplemental-metadata.json")
        == "Photos/IMG_1.jpg"
    )
    assert (
        resolve_sidecar_target_path("Photos/IMG_1.jpg.supplemental-metada.json")
        == "Photos/IMG_1.jpg"
    )
    assert (
        resolve_sidecar_target_path("Photos/IMG_1.jpg(1).json") == "Photos/IMG_1(1).jpg"
    )
    assert resolve_sidecar_target_path("Photos/metadata.json") is None
    assert (
        extract_series_id(Path("takeout-20261226T210939Z-1-001.zip"))
        == "takeout-20261226T210939Z"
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
    assert summary.media_added == 0
    assert summary.sidecars_associated == 0
    assert len(state.payloads) == 0
    assert not (tmp_path / "evil.png").exists()


def test_resolve_user_subdir_enforces_confinement_and_discovery(
    tmp_path: Path,
) -> None:
    scan_root = tmp_path / "user_library"
    scan_root.mkdir()
    inbox = resolve_user_subdir(scan_root, "TakeoutInbox", create=True)
    assert inbox == (scan_root / "TakeoutInbox").resolve()
    assert resolve_user_subdir(scan_root, "", allow_empty=True) == scan_root.resolve()

    for bad in ("", "/etc", "../escape", "sub/../../escape", "C:/Windows", "a\x00b"):
        with pytest.raises(ArchiveSecurityError):
            resolve_user_subdir(scan_root, bad)

    outside = tmp_path / "outside"
    outside.mkdir()
    link = scan_root / "escape_link"
    link.symlink_to(outside, target_is_directory=True)
    with pytest.raises(ArchiveSecurityError):
        resolve_user_subdir(scan_root, "escape_link")

    zip_a = write_zip64(inbox / "takeout-20261229T000000Z-001.zip", {})
    zip_b = write_zip64(inbox / "takeout-20261229T000000Z-002.zip", {})
    (inbox / "readme.txt").write_text("ignore", encoding="utf-8")
    discovered = discover_takeout_zips(inbox)
    assert discovered == [zip_a, zip_b]


def test_import_takeout_zips_progress_and_cancellation(tmp_path: Path) -> None:
    src_dir = tmp_path / "takeout"
    src_dir.mkdir()
    zip_001, zip_002 = build_cross_archive_zips(src_dir)
    dest_dir = tmp_path / "library"
    state_file = tmp_path / "state.json"
    progress_calls: list[tuple[int, int, str]] = []

    config = ImportConfig(dest_root=dest_dir, state_file=state_file, layout="shard")
    summary, state = import_takeout_zips(
        [zip_001, zip_002],
        config,
        on_zip_done=lambda cur, tot, zp, _s: progress_calls.append((cur, tot, zp.name)),
        should_cancel=lambda: len(progress_calls) >= 1,
    )
    assert summary.zips_processed == 1
    assert progress_calls == [(1, 2, zip_001.name)]
    assert len(state.completed_zips) == 1


def test_delete_processed_zip_saves_checkpoint_before_unlink(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import api.metadata.takeout_zip as tz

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

    monkeypatch.setattr(tz, "save_state", fail_save)
    with pytest.raises(OSError, match="disk full"):
        import_takeout_zips([zip_path], config)
    assert zip_path.exists()


def test_changed_archive_updates_source_path_record_and_sidecar(
    tmp_path: Path,
) -> None:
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
    assert rec2.sha256 != rec1.sha256
    assert rec2.dest_path != rec1.dest_path
    assert sidecar_rec.sha256 == rec2.sha256
    assert Path(sidecar_rec.dest_path).read_bytes() == sidecar_v2


def test_reconcile_pending_sidecar_decrements_pending_byte_budget(
    tmp_path: Path,
) -> None:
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
    assert summary.errors == 0
    assert summary.sidecars_associated == 1
    assert len(state.pending_sidecars) == 1


def test_same_basename_zips_in_different_dirs_do_not_collide(
    tmp_path: Path,
) -> None:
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
    assert summary.zips_processed == 2
    assert summary.zips_skipped == 0
    assert summary.media_added == 2
    assert len(state.completed_zips) == 2
