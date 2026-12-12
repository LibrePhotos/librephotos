import { endpoints, type ApiClient, type Photo, type UserAlbumInfo } from "@librephotos/api-client/core";
import { serverPhotoIdsOf } from "@librephotos/local-db";
import { db } from "../db/database";
import { t } from "../i18n";
import { emptyResult, reasonOf, runBounded, type BulkOptions, type BulkResult } from "../lib/runBounded";
import { earlierMd5s, favoriteMinRating } from "../edits/photoEdits";
import { serverCall } from "../server/errors";
import { client, onSessionChange, signedInUser } from "../server/session";
import type { LibraryFile } from "./api";
import { hitOf, type ServerHit } from "./serverHit";
import { NO_SEARCH_FILTERS, serverFiltersOf, serverSortOf, type SearchFilters, type SearchSort } from "./searchModel";

let semanticFor: { userId: number; semantic: Promise<boolean> } | null = null;
onSessionChange(() => {
  if (semanticFor && semanticFor.userId !== signedInUser()) semanticFor = null;
});

function semanticSearch(userId: number): Promise<boolean> {
  if (semanticFor?.userId !== userId) {
    const semantic = serverCall(() => endpoints.fetchUserSelfDetails(client, userId)).then(
      user => (user.semantic_search_topk ?? 0) > 0,
      () => {
        semanticFor = null;
        return false;
      },
    );
    semanticFor = { userId, semantic };
  }
  return semanticFor.semantic;
}

export async function searchServer(query: string, filters: SearchFilters = NO_SEARCH_FILTERS, sort: SearchSort = "relevance"): Promise<ServerHit[]> {
  const userId = signedInUser();
  if (userId === null) return [];
  const [semantic, favoriteMin] = await Promise.all([semanticSearch(userId), favoriteMinRating()]);
  const result = await serverCall(() => endpoints.searchPhotos(client, query, semantic, serverFiltersOf(filters, favoriteMin), serverSortOf(sort)));
  return result.photosFlat.map(photo => hitOf(photo, favoriteMin));
}

export type ServerPhoto = {
  caption: string | null;
  people: string[];
  tags: string[];
  favourite: boolean;
  rating: number;
  place: string | null;
  imageHash: string | null;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export function thingsOf(captions: Record<string, unknown>): string[] {
  const out = new Set<string>();
  for (const [key, value] of Object.entries(captions)) {
    if (!isRecord(value)) continue;
    for (const field of key === "places365" ? ["categories", "environment"] : ["tags"]) {
      const list = value[field];
      for (const t of Array.isArray(list) ? list : [list]) {
        const tag = text(t);
        if (tag) out.add(tag);
      }
    }
  }
  return [...out];
}

export function serverPhotoOf(photo: Photo): ServerPhoto {
  const captions = photo.captions_json ?? {};
  return {
    caption: text(captions.user_caption) ?? text(captions.im2txt),
    people: photo.people.flatMap(p => (p.name ? [p.name] : [])),
    tags: thingsOf(captions),
    favourite: photo.rating >= 4,
    rating: photo.rating,
    place: photo.search_location,
    imageHash: photo.image_hash,
  };
}

export async function fetchServerPhoto(photoId: string): Promise<ServerPhoto> {
  return serverPhotoOf(await serverCall(() => endpoints.fetchPhotoDetails(client, photoId)));
}

export function fetchServerPhotoDetails(photoId: string): Promise<Photo> {
  return serverCall(() => endpoints.fetchPhotoDetails(client, photoId));
}

export function fetchPhotoAlbums(imageHash: string): Promise<UserAlbumInfo[]> {
  return serverCall(() => endpoints.fetchPhotoAlbums(client, imageHash));
}

export function fetchAlbumList(api: ApiClient): Promise<UserAlbumInfo[]> {
  return serverCall(() => endpoints.fetchUserAlbumsList(api));
}

export async function addToServerAlbum(api: ApiClient, album: Pick<UserAlbumInfo, "id" | "title">, photoIds: string[]): Promise<void> {
  await serverCall(() => endpoints.addPhotosToUserAlbum(api, album.id, album.title, photoIds));
}

export async function createServerAlbum(api: ApiClient, title: string, photoIds: string[]): Promise<{ id: number; title: string }> {
  const created = await serverCall(() => endpoints.createUserAlbum(api, title, photoIds));
  return { id: created.id, title: created.title ?? title };
}

const ID_WORKERS = 4;
export const ALBUM_CHUNK = 500;

export type AlbumTarget = { album: Pick<UserAlbumInfo, "id" | "title"> } | { title: string };

async function lookUpServerPhoto(file: LibraryFile, api: ApiClient, userId: number, stored: Map<string, string>): Promise<string | null> {
  const known = stored.get(file.id);
  if (known) return known;
  const earlier = await earlierMd5s(file.id);
  const md5s = [...new Set([file.md5, ...earlier.toReversed()].filter((m): m is string => m !== null && m !== ""))];
  for (const md5 of md5s) {
    const answer = await serverCall(() => endpoints.uploadExists(api, md5, userId));
    if (answer.exists && answer.photo_id) return answer.photo_id;
  }
  return null;
}

export async function addFilesToAlbum(
  files: readonly LibraryFile[],
  target: AlbumTarget,
  api: ApiClient,
  userId: number,
  options: BulkOptions = {},
): Promise<BulkResult<LibraryFile>> {
  const stored = await serverPhotoIdsOf(
    db,
    files.map(f => f.id),
  );
  const found = new Map<LibraryFile, string>();
  const lookup = await runBounded(
    files,
    async file => {
      const id = await lookUpServerPhoto(file, api, userId, stored);
      if (id === null) return "skipped";
      found.set(file, id);
      return "done";
    },
    { ...options, workers: ID_WORKERS, onProgress: p => options.onProgress?.({ ...p, label: t("selection.lookingUp") }) },
  );
  const result: BulkResult<LibraryFile> = { ...emptyResult(files.length), skipped: lookup.skipped, failed: lookup.failed };
  if (lookup.stopped) {
    return { ...result, stopped: true, pending: [...lookup.done, ...lookup.pending] };
  }
  let album = "album" in target ? target.album : null;
  const add = async (ids: string[]) => {
    if (album) await addToServerAlbum(api, album, ids);
    else if ("title" in target) album = await createServerAlbum(api, target.title, ids);
  };
  const hits = lookup.done;
  let sent = 0;
  options.onProgress?.({ finished: 0, total: hits.length, label: t("selection.adding") });
  for (let at = 0; at < hits.length; at += ALBUM_CHUNK) {
    if (options.shouldStop?.()) {
      result.stopped = true;
      result.pending.push(...hits.slice(at));
      break;
    }
    const chunk = hits.slice(at, at + ALBUM_CHUNK);
    const ids = [...new Set(chunk.map(f => found.get(f) ?? ""))].filter(id => id !== "");
    try {
      await add(ids);
      result.done.push(...chunk);
      sent += chunk.length;
      options.onProgress?.({ finished: sent, total: hits.length, label: t("selection.adding") });
    } catch (err) {
      const rest = album ? chunk : hits.slice(at);
      result.failed.push(...rest.map(item => ({ item, error: reasonOf(err) })));
      if (!album) break;
    }
  }
  return result;
}
