import { localMyAlbumTitleKey, type LocalMyAlbumRow } from "@librephotos/local-db";
import type { FileEntry, FileKind } from "../ipc";

export type LocalAlbum = { id: number; title: string; count: number; cover: FileEntry | null; coverId: string | null; chosenCover: string | null };

const KINDS: readonly FileKind[] = ["image", "raw", "video"];

function coverOf(row: LocalMyAlbumRow): FileEntry | null {
  if (row.cover_uri === null) return null;
  const path = row.cover_uri;
  return {
    path,
    name: path.split(/[\\/]/).pop() ?? path,
    size: 0,
    modifiedMs: row.cover_modified_at ?? 0,
    kind: KINDS.find(k => k === row.cover_type) ?? "image",
  };
}

export function localAlbumOf(row: LocalMyAlbumRow): LocalAlbum {
  return { id: row.id, title: row.title, count: row.photo_count, cover: coverOf(row), coverId: row.cover_id, chosenCover: row.cover_asset_id };
}

export function byTitle<T extends { title: string }>(albums: readonly T[], locale?: string): T[] {
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  return [...albums].sort((a, b) => collator.compare(a.title, b.title));
}

export const titleKey = localMyAlbumTitleKey;

export function titleTaken(title: string, albums: readonly { id: number; title: string }[], except: number | null = null): boolean {
  const key = titleKey(title);
  return albums.some(a => a.id !== except && titleKey(a.title) === key);
}
