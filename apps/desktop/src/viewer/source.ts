import { bigThumbnailUrl, photoUrl, squareThumbnailUrl, videoUrl } from "@librephotos/api-client/core";
import type { FileEntry, ServerMedia } from "../ipc";

export type ServerPhotoRef = { imageHash: string; video: boolean; date: string | null };
export type ServerAccount = { server: string; userId: number };
export type ServerEntry = FileEntry & { server: ServerMedia };

export type ViewerSource = { title: string; files: FileEntry[]; index: number };

export function isServerEntry(file: FileEntry | null | undefined): file is ServerEntry {
  return file?.server !== undefined;
}

export function serverEntry(photo: ServerPhotoRef, account: ServerAccount): ServerEntry {
  const { server, userId } = account;
  const hash = photo.imageHash;
  const full = photo.video ? videoUrl(server, hash) : photoUrl(server, hash);
  const big = bigThumbnailUrl(server, hash);
  const taken = photo.date ? Date.parse(photo.date) : NaN;
  return {
    path: photoUrl(server, hash),
    name: photo.video ? "Video on LibrePhotos" : "Photo on LibrePhotos",
    size: 0,
    modifiedMs: Number.isFinite(taken) ? taken : 0,
    kind: photo.video ? "video" : "image",
    server: {
      imageHash: hash,
      server,
      userId,
      thumb: photo.video ? big : squareThumbnailUrl(server, hash),
      screen: big,
      full,
    },
  };
}

export function serverSource(title: string, photos: readonly ServerPhotoRef[], index: number, account: ServerAccount): ViewerSource {
  return { title, files: photos.map(p => serverEntry(p, account)), index };
}
