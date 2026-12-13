import type { CoverColumns } from "@librephotos/local-db";
import { shownEditOfRow } from "../edits/shownEdit";
import type { FileEntry, FileKind } from "../ipc";

const KINDS: readonly FileKind[] = ["image", "raw", "video"];

export function coverOf(row: CoverColumns): FileEntry | null {
  if (row.cover_uri === null) return null;
  const path = row.cover_uri;
  return {
    path,
    name: path.split(/[\\/]/).pop() ?? path,
    size: 0,
    modifiedMs: row.cover_modified_at ?? 0,
    kind: KINDS.find(k => k === row.cover_type) ?? "image",
    edit: shownEditOfRow(row.cover_edit),
  };
}
