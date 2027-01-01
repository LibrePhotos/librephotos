from __future__ import annotations

import glob
import uuid
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from api.directory_watcher import scan_photos
from api.metadata.takeout_zip import (
    ImportConfig,
    LayoutMode,
    acquire_state_lock,
    import_takeout_zips,
    load_state,
    save_state,
)
from api.models import User


class Command(BaseCommand):
    help = "Stream-import Google Takeout ZIP64 archives with SHA-256 deduplication"

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--source-glob", required=True)
        parser.add_argument("--dest", required=True)
        parser.add_argument(
            "--layout",
            choices=("shard", "relative"),
            default="shard",
        )
        parser.add_argument("--state-file", default="")
        parser.add_argument("--no-keep-json", action="store_true")
        parser.add_argument("--delete-processed-zips", action="store_true")
        parser.add_argument("--force-replay", action="store_true")
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--user", default="")
        parser.add_argument("--scan", action="store_true")

    def handle(self, *args: Any, **options: Any) -> None:
        source_glob: str = options["source_glob"]
        dest_root = Path(options["dest"])
        layout: LayoutMode = options["layout"]
        state_file = (
            Path(options["state_file"])
            if options["state_file"]
            else dest_root / ".takeout_import_state.json"
        )
        dry_run = bool(options["dry_run"])
        scan_user: User | None = None
        if options["scan"] and not dry_run:
            username: str = options["user"]
            if not username:
                raise CommandError("--scan requires --user <username>")
            scan_user = User.objects.filter(username=username).first()
            if scan_user is None:
                raise CommandError(f"User not found: {username}")

        matched = sorted(
            Path(p)
            for p in glob.glob(source_glob)
            if Path(p).is_file() and Path(p).suffix.lower() == ".zip"
        )
        if not matched:
            raise CommandError(f"No .zip files matched --source-glob: {source_glob}")

        delete_zips = bool(options["delete_processed_zips"])
        config = ImportConfig(
            dest_root=dest_root,
            state_file=state_file,
            layout=layout,
            keep_json=not bool(options["no_keep_json"]),
            delete_processed_zips=delete_zips,
            force_replay=bool(options["force_replay"]),
            dry_run=dry_run,
            fsync_files=delete_zips,
        )
        summary, state = import_takeout_zips(matched, config)
        self.stdout.write(
            f"Processed {summary.zips_processed} zip(s) "
            f"(skipped={summary.zips_skipped}, deleted={summary.zips_deleted}, "
            f"added={summary.media_added}, dedup={summary.media_deduplicated}, "
            f"sidecars={summary.sidecars_associated}, pending={summary.sidecars_pending}, "
            f"conflicts={summary.sidecar_conflicts}, errors={summary.errors})."
        )
        scan_targets = list(state.pending_scan_files)
        if scan_user is not None and scan_targets:
            scan_result = scan_photos(
                scan_user, False, uuid.uuid4(), scan_files=scan_targets
            )
            if scan_result is not False:
                with acquire_state_lock(state_file):
                    latest = load_state(state_file)
                    scanned_set = set(scan_targets)
                    latest.pending_scan_files = [
                        p for p in latest.pending_scan_files if p not in scanned_set
                    ]
                    save_state(state_file, latest)
        if summary.errors > 0:
            raise CommandError(
                f"Takeout import completed with {summary.errors} error(s)."
            )
