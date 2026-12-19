import { endpoints, type Photo, type Tag, type UserAlbumInfo } from "@librephotos/api-client/core";
import { useEffect, useSyncExternalStore } from "react";
import { clientFor } from "../edits/serverSync";
import { t } from "../i18n";
import type { FileEntry } from "../ipc";
import { errorText } from "../lib/infoCache";
import { serverCall } from "../server/errors";
import { onSessionChange, serverUrl, signedInUser } from "../server/session";
import { isServerEntry, type ServerEntry } from "./source";

export type ServerPhotoData = { photo: Photo; albums: UserAlbumInfo[] | null; tags: Tag[] | null };

export type ServerPhotoState =
  | { status: "off" }
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; data: ServerPhotoData };

type Slot = { state: ServerPhotoState; flight: number; latest: Promise<boolean> };

const MAX_SLOTS = 64;
const slots = new Map<string, Slot>();
const listeners = new Set<() => void>();
let tick = 0;
const watched = new Map<string, { file: FileEntry; count: number }>();

function notify(): void {
  tick++;
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function serverPhotoName(photo: Photo, fallback: string): string {
  const main = photo.file_variants?.find(v => v.is_main)?.filename;
  const path = main ?? photo.image_path[0] ?? null;
  if (!path) return fallback;
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || fallback;
}

export function serverKeyOf(file: FileEntry): string | null {
  if (!isServerEntry(file)) return null;
  const { server, userId, imageHash } = file.server;
  return `${server}|${userId}|${imageHash}`;
}

async function fetchData(file: FileEntry): Promise<ServerPhotoData> {
  if (!isServerEntry(file)) throw new Error(t("errors.notServerPhoto"));
  const { server, userId, imageHash } = file.server;
  const api = clientFor({ server, userId });
  const photo = await serverCall(() => endpoints.fetchPhotoDetails(api, imageHash));
  const owned = photo.owner.id === userId;
  const [albums, tags] = await Promise.all([
    owned ? serverCall(() => endpoints.fetchPhotoAlbums(api, imageHash)).catch(() => null) : Promise.resolve(null),
    owned ? serverCall(() => endpoints.fetchPhotoTags(api, photo.id)).catch(() => null) : Promise.resolve(null),
  ]);
  return { photo, albums, tags };
}

function trim(): void {
  for (const key of slots.keys()) {
    if (slots.size <= MAX_SLOTS) return;
    slots.delete(key);
  }
}

export function loadServerPhoto(file: FileEntry): Promise<boolean> {
  const key = serverKeyOf(file);
  if (key === null) return Promise.resolve(false);
  const before = slots.get(key);
  const flight = (before?.flight ?? 0) + 1;
  const state: ServerPhotoState = before?.state.status === "ready" ? before.state : { status: "loading" };
  const settle = (next: ServerPhotoState | null, ok: boolean): Promise<boolean> | boolean => {
    const now = slots.get(key);
    if (now === undefined) return ok;
    if (now.flight !== flight) return now.latest;
    if (next !== null) slots.set(key, { ...now, state: next });
    notify();
    return ok;
  };
  const latest = fetchData(file).then(
    data => settle({ status: "ready", data }, true),
    (err: unknown) => settle(slots.get(key)?.state.status === "ready" ? null : { status: "error", error: errorText(err) }, false),
  );
  slots.set(key, { state, flight, latest });
  trim();
  notify();
  return latest;
}

export function peekServerPhoto(file: FileEntry | null): ServerPhotoState {
  const key = file ? serverKeyOf(file) : null;
  if (key === null) return { status: "off" };
  return slots.get(key)?.state ?? { status: "loading" };
}

export function watchServerPhoto(file: FileEntry): () => void {
  const key = serverKeyOf(file);
  if (key === null) return () => undefined;
  const seen = watched.get(key);
  watched.set(key, { file, count: (seen?.count ?? 0) + 1 });
  if (!slots.has(key)) void loadServerPhoto(file);
  return () => {
    const now = watched.get(key);
    if (!now) return;
    if (now.count <= 1) watched.delete(key);
    else watched.set(key, { ...now, count: now.count - 1 });
  };
}

export function useServerPhoto(file: FileEntry | null): ServerPhotoState {
  useSyncExternalStore(subscribe, () => tick);
  const key = file ? serverKeyOf(file) : null;
  useEffect(() => (file && key !== null ? watchServerPhoto(file) : undefined), [key]);
  return peekServerPhoto(file);
}

export function forgetServerPhotos(): void {
  slots.clear();
  notify();
  for (const { file } of watched.values()) void loadServerPhoto(file);
}

export function accountMatches(file: ServerEntry): boolean {
  return serverUrl() === file.server.server && signedInUser() === file.server.userId;
}

export function useAccountMatches(file: ServerEntry | null): boolean {
  return useSyncExternalStore(onSessionChange, () => file !== null && accountMatches(file));
}

let account = `${serverUrl()}|${signedInUser()}`;
onSessionChange(() => {
  const now = `${serverUrl()}|${signedInUser()}`;
  if (now === account) return;
  account = now;
  forgetServerPhotos();
});
