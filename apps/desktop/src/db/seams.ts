import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { t } from "../i18n";
import type { FileKind, Unread } from "../ipc";

export type FsEntry = { path: string; folder: string; name: string; size: number; mtimeMs: number; sidecarMs: number | null; kind: FileKind };
export type DirStamp = { path: string; mtimeMs: number; skipped: boolean };
export type WalkBatch = { files: FsEntry[]; dirs: DirStamp[]; done: boolean };
export type WalkOptions = { since?: Readonly<Record<string, number>>; onDirs?: (dirs: DirStamp[]) => void };
export type FileMeta = {
  path: string;
  format: string;
  width: number | null;
  height: number | null;
  takenAt: string | null;
  takenMs: number | null;
  cameraMake: string | null;
  cameraModel: string | null;
  camera: string | null;
  lens: string | null;
  iso: number | null;
  aperture: number | null;
  focalLength: number | null;
  focalLength35mm: number | null;
  shutterSeconds: number | null;
  lat: number | null;
  lon: number | null;
  durationMs: number | null;
  unread: Unread | null;
  rating: number | null;
  caption: string | null;
  keywords: string[];
  subsec: string | null;
  serial: string | null;
  imageNumber: number | null;
  burstMode: number | null;
  continuousDrive: number | null;
  sequenceNumber: number | null;
};
export type Fingerprint = { md5: string | null; md5Error: string | null; md5Retry: boolean; phash: string | null; phashError: string | null; phashRetry: boolean };
export type FsRenamed = { from: string; to: string; dir: boolean };
export type FsChanges = { root: string; created: FsEntry[]; modified: FsEntry[]; removed: string[]; renamed: FsRenamed[]; rescan: boolean };

function needTauri(): void {
  if (!isTauri()) throw new Error(t("errors.desktopOnly"));
}

export async function walkRoot(
  root: string,
  onBatch: (files: FsEntry[]) => void | Promise<void>,
  opts: WalkOptions = {},
): Promise<number> {
  needTauri();
  let pending = Promise.resolve();
  let finished: () => void = () => undefined;
  const lastBatch = new Promise<void>(resolve => (finished = resolve));
  const channel = new Channel<WalkBatch>(batch => {
    pending = pending.then(async () => {
      if (batch.dirs.length > 0) opts.onDirs?.(batch.dirs);
      if (batch.files.length > 0) await onBatch(batch.files);
      if (batch.done) finished();
    });
  });
  const total = await invoke<number>("fs_walk", { root, since: opts.since ?? null, onBatch: channel });
  await lastBatch;
  await pending;
  return total;
}

export const watchRoot = (root: string): Promise<string> => (needTauri(), invoke<string>("fs_watch", { root }));
export const unwatchRoot = (root: string): Promise<boolean> => (needTauri(), invoke<boolean>("fs_unwatch", { root }));

export const readMetadata = (paths: string[]): Promise<(FileMeta | null)[]> =>
  paths.length === 0 ? Promise.resolve([]) : (needTauri(), invoke<(FileMeta | null)[]>("fs_read_metadata", { paths }));

export const statPaths = (paths: string[]): Promise<(FsEntry | null)[]> =>
  paths.length === 0 ? Promise.resolve([]) : (needTauri(), invoke<(FsEntry | null)[]>("fs_stat", { paths }));

export const goneFrom = (path: string, folder: string): Promise<boolean> => (needTauri(), invoke<boolean>("fs_gone", { path, folder }));

export const md5File = (path: string): Promise<string> => (needTauri(), invoke<string>("fs_md5", { path }));

export const fingerprintFile = (path: string, wants: { md5: boolean; phash: boolean }): Promise<Fingerprint> =>
  (needTauri(), invoke<Fingerprint>("fs_fingerprint", { path, md5: wants.md5, phash: wants.phash }));

export const phashGroups = (hashes: (string | null)[], threshold: number): Promise<number[][]> =>
  hashes.length < 2 ? Promise.resolve([]) : (needTauri(), invoke<number[][]>("phash_groups", { hashes, threshold }));

export function onFsChanged(handler: (changes: FsChanges) => void): () => void {
  if (!isTauri()) return () => undefined;
  let unlisten: UnlistenFn | null = null;
  let disposed = false;
  void listen<FsChanges>("fs://changed", e => handler(e.payload)).then(fn => {
    if (disposed) fn();
    else unlisten = fn;
  });
  return () => {
    disposed = true;
    unlisten?.();
  };
}
