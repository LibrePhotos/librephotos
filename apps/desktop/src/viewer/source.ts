import { bigThumbnailUrl, photoUrl, squareThumbnailUrl, videoUrl } from "@librephotos/api-client/core";
import { t } from "../i18n";
import type { FileEntry, ServerMedia } from "../ipc";

export type ServerPhotoRef = { imageHash: string; video: boolean; date: string | null };
export type ServerAccount = { server: string; userId: number };
export type ServerEntry = FileEntry & { server: ServerMedia };

export type ViewerSource = { title: string; files: FileEntry[]; index: number; more?: Promise<FileEntry[]>; slideshow?: boolean };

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
    name: photo.video ? t("source.serverVideo") : t("source.serverPhoto"),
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

export function withWholeList(
  shown: { files: FileEntry[]; index: number },
  opened: readonly FileEntry[],
  whole: readonly FileEntry[],
): { files: FileEntry[]; index: number } | null {
  const still = new Set(shown.files.map(f => f.path));
  const removed = new Set(opened.filter(f => !still.has(f.path)).map(f => f.path));
  const files = whole.filter(f => !removed.has(f.path));
  const current = shown.files[shown.index]?.path;
  const index = files.findIndex(f => f.path === current);
  return index < 0 ? null : { files, index };
}
