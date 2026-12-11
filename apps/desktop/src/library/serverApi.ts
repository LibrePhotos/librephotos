import { endpoints, type ApiClient, type Photo, type UserAlbumInfo } from "@librephotos/api-client/core";
import { runBounded } from "../lib/runBounded";
import { favoriteMinRating } from "../edits/photoEdits";
import { serverCall } from "../server/errors";
import { client, onSessionChange, signedInUser } from "../server/session";
import type { LibraryFile } from "./api";
import { hitOf, type ServerHit } from "./serverHit";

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

export async function searchServer(query: string): Promise<ServerHit[]> {
  const userId = signedInUser();
  if (userId === null) return [];
  const [semantic, favoriteMin] = await Promise.all([semanticSearch(userId), favoriteMinRating()]);
  const result = await serverCall(() => endpoints.searchPhotos(client, query, semantic));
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

export async function createServerAlbum(api: ApiClient, title: string, photoIds: string[]): Promise<void> {
  await serverCall(() => endpoints.createUserAlbum(api, title, photoIds));
}

const ID_WORKERS = 4;

export type ServerPhotoIds = { ids: string[]; missing: number };

export async function serverPhotoIds(files: readonly LibraryFile[], api: ApiClient, userId: number): Promise<ServerPhotoIds> {
  const ids: string[] = [];
  const result = await runBounded(
    files,
    async file => {
      if (!file.md5) return "skipped";
      const md5 = file.md5;
      const answer = await serverCall(() => endpoints.uploadExists(api, md5, userId));
      if (!answer.exists || !answer.photo_id) return "skipped";
      ids.push(answer.photo_id);
      return "done";
    },
    { workers: ID_WORKERS },
  );
  const failure = result.failed[0];
  if (failure && ids.length === 0) throw new Error(failure.error);
  return { ids: [...new Set(ids)], missing: files.length - ids.length };
}
