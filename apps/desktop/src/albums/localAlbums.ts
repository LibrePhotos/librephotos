import {
  addToLocalMyAlbum,
  createLocalMyAlbum,
  deleteLocalMyAlbum,
  localMyAlbumById,
  localMyAlbumPhotos,
  localMyAlbums,
  localMyAlbumsOf,
  removeFromLocalMyAlbum,
  renameLocalMyAlbum,
  setLocalMyAlbumCover,
  type AddedToLocalMyAlbum,
  type CreatedLocalMyAlbum,
  type LocalMyAlbumRef,
} from "@librephotos/local-db";
import { db } from "../db/database";
import { createLiveStore } from "../db/live";
import { t } from "../i18n";
import { inTauri } from "../ipc";
import { fileOf, type LibraryFile } from "../library/api";
import { addedText, byTitle, localAlbumOf, oneAtATime, type LocalAlbum } from "./localAlbumModel";

export { addedText, byTitle, localAlbumOf, titleKey, titleTaken, type LocalAlbum } from "./localAlbumModel";

export type LocalAlbumPage = { album: LocalAlbum | null; files: LibraryFile[] };

export const LOCAL_ALBUM_TABLES = ["local_my_album", "local_my_album_asset", "local_asset", "local_album_asset", "local_album"] as const;

const desktopOnly = () => Promise.reject(new Error(t("errors.desktopOnly")));

export async function loadLocalAlbums(): Promise<LocalAlbum[]> {
  if (!inTauri) return [];
  return byTitle((await localMyAlbums(db)).map(localAlbumOf));
}

export async function loadLocalAlbumPage(id: number): Promise<LocalAlbumPage> {
  if (!inTauri) return { album: null, files: [] };
  const [row, photos] = await Promise.all([localMyAlbumById(db, id), localMyAlbumPhotos(db, id)]);
  return { album: row ? localAlbumOf(row) : null, files: row ? photos.map(fileOf) : [] };
}

export async function localAlbumsOfFile(assetId: string): Promise<LocalMyAlbumRef[]> {
  if (!inTauri) return [];
  return byTitle(await localMyAlbumsOf(db, assetId));
}

export const createLocalAlbum = (title: string, files: readonly LibraryFile[] = []): Promise<CreatedLocalMyAlbum> =>
  inTauri ? createLocalMyAlbum(db, title, files.map(f => f.id)) : desktopOnly();

export const addToLocalAlbum = (id: number, files: readonly LibraryFile[]): Promise<AddedToLocalMyAlbum> =>
  inTauri ? addToLocalMyAlbum(db, id, files.map(f => f.id)) : desktopOnly();

export const removeFromLocalAlbum = (id: number, files: readonly LibraryFile[]): Promise<number> =>
  inTauri ? removeFromLocalMyAlbum(db, id, files.map(f => f.id)) : desktopOnly();

export const renameLocalAlbum = (id: number, title: string): Promise<"renamed" | "taken" | "missing"> =>
  inTauri ? renameLocalMyAlbum(db, id, title) : desktopOnly();

export const deleteLocalAlbum = (id: number): Promise<void> => (inTauri ? deleteLocalMyAlbum(db, id) : desktopOnly());

export const setLocalAlbumCover = (id: number, assetId: string | null): Promise<boolean> =>
  inTauri ? setLocalMyAlbumCover(db, id, assetId) : desktopOnly();

export async function addFilesToLocalAlbum(
  target: { album: { id: number; title: string } } | { title: string },
  files: readonly LibraryFile[],
): Promise<{ text: string; error: boolean }> {
  const title = "album" in target ? target.album.title : target.title;
  const result = "album" in target ? { ...(await addToLocalAlbum(target.album.id, files)), created: false } : await createLocalAlbum(title, files);
  return addedText({ title, requested: files.length, added: result.added, inAlbum: result.inAlbum, created: result.created });
}

export async function addFileToLocalAlbum(target: { album: { id: number; title: string } } | { title: string }, file: LibraryFile): Promise<void> {
  const { error } = await addFilesToLocalAlbum(target, [file]);
  if (error) throw new Error(t("albums.notInLibrary"));
}

const listStore = createLiveStore<LocalAlbum[] | null>(null);
const pageStore = createLiveStore<LocalAlbumPage | null>(null, 4);
const ofStore = createLiveStore<LocalMyAlbumRef[] | null>(null, 8);

const loadList = oneAtATime(loadLocalAlbums);
const PAGE_LOADS = 8;
const pageLoads = new Map<number, () => Promise<LocalAlbumPage>>();

function pageLoad(id: number): () => Promise<LocalAlbumPage> {
  const held = pageLoads.get(id);
  if (held) return held;
  const load = oneAtATime(() => loadLocalAlbumPage(id));
  pageLoads.set(id, load);
  for (const old of pageLoads.keys()) {
    if (pageLoads.size <= PAGE_LOADS) break;
    pageLoads.delete(old);
  }
  return load;
}

export function useLocalAlbums(): LocalAlbum[] | null {
  return listStore.use("local-albums", LOCAL_ALBUM_TABLES, loadList)[0];
}

export function useLocalAlbumPage(id: number): LocalAlbumPage | null {
  return pageStore.use(`local-album:${id}`, LOCAL_ALBUM_TABLES, pageLoad(id))[0];
}

export function useLocalAlbumsOf(assetId: string | null): LocalMyAlbumRef[] | null {
  const load = () => (assetId === null ? Promise.resolve([]) : localAlbumsOfFile(assetId));
  return ofStore.use(`local-albums-of:${assetId ?? ""}`, assetId === null ? [] : LOCAL_ALBUM_TABLES, load)[0];
}
