import { bigThumbnailUrl } from "@librephotos/api-client/core";
import { useSyncExternalStore } from "react";
import type { ServerEntry } from "./source";

export type FaceBox = { top: number; bottom: number; left: number; right: number };
export type FaceHover = { path: string; frameSrc: string; box: FaceBox };
export type Placement = { x: number; y: number; w: number; h: number };

let current: FaceHover | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setFaceHover(next: FaceHover | null): void {
  if (current === next) return;
  current = next;
  for (const l of listeners) l();
}

export function clearFaceHover(path: string): void {
  if (current?.path === path) setFaceHover(null);
}

export function useFaceHover(path: string): FaceHover | null {
  const hover = useSyncExternalStore(subscribe, () => current);
  return hover?.path === path ? hover : null;
}

export function facePlacement(box: FaceBox, frame: { w: number; h: number }): Placement | null {
  if (frame.w <= 0 || frame.h <= 0) return null;
  const left = Math.max(0, Math.min(box.left, box.right));
  const right = Math.min(frame.w, Math.max(box.left, box.right));
  const top = Math.max(0, Math.min(box.top, box.bottom));
  const bottom = Math.min(frame.h, Math.max(box.top, box.bottom));
  if (right <= left || bottom <= top) return null;
  return { x: left / frame.w, y: top / frame.h, w: (right - left) / frame.w, h: (bottom - top) / frame.h };
}

export function faceHoverOf(
  stagePath: string,
  file: ServerEntry,
  photo: { local_orientation?: number },
  local: boolean,
): ((box: FaceBox | null) => void) | undefined {
  if (local && photo.local_orientation !== undefined && photo.local_orientation !== 1) return undefined;
  const frameSrc = bigThumbnailUrl(file.server.server, file.server.imageHash);
  return box => setFaceHover(box ? { path: stagePath, frameSrc, box } : null);
}
