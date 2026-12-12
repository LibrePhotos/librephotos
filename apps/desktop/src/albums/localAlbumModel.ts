import { localMyAlbumTitleKey, type LocalMyAlbumRow } from "@librephotos/local-db";
import { t } from "../i18n";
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

export type AddedToAlbum = { title: string; requested: number; added: number; inAlbum: number; created: boolean };

export function addedText({ title, requested, added, inAlbum, created }: AddedToAlbum): { text: string; error: boolean } {
  if (inAlbum === 0) return { text: t("albums.noneAdded", { title }), error: true };
  const lead = created
    ? t("toasts.createnewalbum", { count: added, title })
    : added === requested
      ? t("selection.addedAll", { count: added, title })
      : t("selection.addedSome", { added, count: requested, title });
  const already = inAlbum - added;
  const missing = requested - inAlbum;
  const tail = [
    ...(already > 0 ? [t("selection.alreadyIn", { count: already })] : []),
    ...(missing > 0 ? [t("selection.notInLibrary", { count: missing })] : []),
  ];
  return { text: [lead, ...tail].join(", "), error: false };
}

export function oneAtATime<T>(load: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | null = null;
  let next: Promise<T> | null = null;
  const start = (): Promise<T> => {
    const mine = load();
    running = mine;
    const clear = () => {
      if (running === mine) running = null;
    };
    mine.then(clear, clear);
    return mine;
  };
  return () => {
    if (running === null && next === null) return start();
    next ??= (running ?? Promise.resolve())
      .then(
        () => undefined,
        () => undefined,
      )
      .then(() => {
        next = null;
        return start();
      });
    return next;
  };
}
