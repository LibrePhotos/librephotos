import { endpoints, type ApiClient, type DatePhotosGroup, type IncompleteDatePhotosGroup, type PhotoHash, type PigPhoto } from "@librephotos/api-client/core";
import { serverCall } from "../server/errors";
import { hitOf, type ServerHit } from "../library/serverHit";

export type AlbumKind = "user" | "event" | "person" | "place" | "thing";

export const ALBUM_KINDS: readonly AlbumKind[] = ["user", "person", "event", "place", "thing"];

export type Cover = { imageHash: string; video: boolean };

export type AlbumCard = {
  kind: AlbumKind;
  id: number;
  title: string;
  count: number;
  cover: Cover | null;
  face: string | null;
};

export type AlbumPhotos = { title: string; photos: ServerHit[]; total: number; done: boolean };

const PERSON_CHUNK = { photos: 300, requests: 8 };

const coverOf = (photo: PhotoHash | null | undefined): Cover | null =>
  photo ? { imageHash: photo.image_hash, video: photo.video } : null;

export function faceFileOf(faceUrl: string | null): string | null {
  const name = faceUrl?.split("/").pop();
  return name ? name : null;
}

export async function fetchAlbumCards(api: ApiClient, kind: AlbumKind): Promise<AlbumCard[]> {
  switch (kind) {
    case "user": {
      const list = await serverCall(() => endpoints.fetchUserAlbumsList(api));
      return list.map(a => ({ kind, id: a.id, title: a.title, count: a.photo_count, cover: coverOf(a.cover_photo), face: null }));
    }
    case "event": {
      const list = await serverCall(() => endpoints.fetchAutoAlbumsList(api));
      return list.map(a => ({ kind, id: a.id, title: a.title, count: a.photo_count, cover: coverOf(a.photos), face: null }));
    }
    case "person": {
      const list = await serverCall(() => endpoints.fetchPeopleAlbums(api, { pageSize: 1000 }));
      return list
        .filter(p => p.face_count > 0)
        .map(p => ({
          kind,
          id: p.id,
          title: p.name,
          count: p.face_count,
          cover: p.face_photo_url ? { imageHash: p.face_photo_url, video: p.video ?? false } : null,
          face: faceFileOf(p.face_url),
        }));
    }
    case "place": {
      const list = await serverCall(() => endpoints.fetchPlaceAlbumsList(api));
      return list.map(a => ({ kind, id: a.id, title: a.title, count: a.photo_count, cover: coverOf(a.cover_photos[0]), face: null }));
    }
    case "thing": {
      const list = await serverCall(() => endpoints.fetchThingAlbumsList(api));
      return list.map(a => ({ kind, id: a.id, title: a.title, count: a.photo_count, cover: coverOf(a.cover_photos[0]), face: null }));
    }
  }
}

export function refOf(photo: PigPhoto, favoriteMin: number, groupDate: string | null = null): ServerHit {
  return { ...hitOf(photo, favoriteMin), date: photo.date || groupDate };
}

export function refsOfGroups(groups: readonly DatePhotosGroup[], favoriteMin: number): ServerHit[] {
  return groups.flatMap(g => g.items.map(p => refOf(p, favoriteMin, g.date)));
}

function whole(title: string, photos: ServerHit[]): AlbumPhotos {
  return { title, photos, total: photos.length, done: true };
}

async function fetchPersonPhotos(
  api: ApiClient,
  id: number,
  favoriteMin: number,
  emit: (partial: AlbumPhotos) => void,
  live: () => boolean,
): Promise<AlbumPhotos> {
  const [person, list] = await Promise.all([
    serverCall(() => endpoints.fetchPerson(api, id)),
    serverCall(() => endpoints.fetchDayList(api, { person: id })),
  ]);
  const days: readonly IncompleteDatePhotosGroup[] = list.days;
  const total = days.reduce((n, d) => n + d.numberOfItems, 0);
  const photos: ServerHit[] = [];
  let cursor: endpoints.DateAlbumCursor | null = days.length > 0 ? { group: 0, after: null } : null;
  while (cursor !== null && live()) {
    const from: endpoints.DateAlbumCursor = cursor;
    const chunk = await serverCall(() => endpoints.fetchDateAlbumPhotosChunk(api, days, from, { person: id }, PERSON_CHUNK));
    photos.push(...chunk.photos.map(p => refOf(p, favoriteMin)));
    cursor = chunk.next;
    if (cursor !== null) emit({ title: person.name, photos: [...photos], total: Math.max(total, photos.length), done: false });
  }
  return { title: person.name, photos, total: photos.length, done: true };
}

export async function fetchAlbumPhotos(
  api: ApiClient,
  kind: AlbumKind,
  id: number,
  favoriteMin: number,
  emit: (partial: AlbumPhotos) => void = () => undefined,
  live: () => boolean = () => true,
): Promise<AlbumPhotos> {
  switch (kind) {
    case "user": {
      const album = await serverCall(() => endpoints.fetchUserAlbum(api, id));
      return whole(album.title, refsOfGroups(album.grouped_photos, favoriteMin));
    }
    case "event": {
      const album = await serverCall(() => endpoints.fetchAutoAlbum(api, id));
      return whole(
        album.title,
        album.photos.map(p => ({
          imageHash: p.image_hash,
          video: p.video,
          date: p.exif_timestamp || null,
          videoMs: null,
          rating: p.rating,
          favorite: p.rating >= favoriteMin,
          thumbhash: null,
        })),
      );
    }
    case "place": {
      const album = await serverCall(() => endpoints.fetchPlaceAlbum(api, id));
      return whole(album.title, refsOfGroups(album.grouped_photos, favoriteMin));
    }
    case "thing": {
      const album = await serverCall(() => endpoints.fetchThingAlbum(api, id));
      return whole(album.title, refsOfGroups(album.grouped_photos, favoriteMin));
    }
    case "person":
      return fetchPersonPhotos(api, id, favoriteMin, emit, live);
  }
}

const WEB_LIST: Record<AlbumKind, string> = {
  user: "/album/user",
  event: "/album/events",
  person: "/album/persons",
  place: "/album/places",
  thing: "/album/things",
};

export function webPathOf(kind: AlbumKind, id?: number): string {
  return id === undefined ? WEB_LIST[kind] : `${WEB_LIST[kind]}/${id}`;
}
