import { z } from "zod";
import { readStored, STORAGE_KEYS, writeStored } from "../../util/storage";

const KEPT = 200;

const StoredAlbums = z.array(z.tuple([z.string(), z.string()])).catch([]);

function stored(): [string, string][] {
  return readStored(STORAGE_KEYS.photoBookAlbums, StoredAlbums, []);
}

export function rememberBookAlbum(bookId: string, albumId: string): void {
  const others = stored().filter(([book]) => book !== bookId);
  writeStored(STORAGE_KEYS.photoBookAlbums, [...others, [bookId, albumId]].slice(-KEPT));
}

export function albumOfBook(bookId: string): string | null {
  return stored().find(([book]) => book === bookId)?.[1] ?? null;
}
