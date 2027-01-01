from __future__ import annotations

import glob
import uuid
from pathlib import Path
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from api.directory_watcher import scan_photos
from api.metadata.takeout_zip import ImportConfig, LayoutMode, import_takeout_zips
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
        matched = sorted(
            Path(p)
            for p in glob.glob(source_glob)
            if Path(p).is_file() and Path(p).suffix.lower() == ".zip"
        )
        if not matched:
            raise CommandError(f"No .zip files matched --source-glob: {source_glob}")

        config = ImportConfig(
            dest_root=dest_root,
            state_file=state_file,
            layout=layout,
            keep_json=not bool(options["no_keep_json"]),
            delete_processed_zips=bool(options["delete_processed_zips"]),
            force_replay=bool(options["force_replay"]),
            dry_run=bool(options["dry_run"]),
        )
        summary, _ = import_takeout_zips(matched, config)
        self.stdout.write(
            f"Processed {summary.zips_processed} zip(s) "
            f"(skipped={summary.zips_skipped}, deleted={summary.zips_deleted}, "
            f"added={summary.media_added}, dedup={summary.media_deduplicated}, "
            f"sidecars={summary.sidecars_associated}, pending={summary.sidecars_pending}, "
            f"conflicts={summary.sidecar_conflicts}, errors={summary.errors})."
        )
        if options["scan"] and summary.imported_files and not config.dry_run:
            username: str = options["user"]
            if not username:
                raise CommandError("--scan requires --user <username>")
            user = User.objects.filter(username=username).first()
            if user is None:
                raise CommandError(f"User not found: {username}")
            scan_photos(user, False, uuid.uuid4(), scan_files=summary.imported_files)
