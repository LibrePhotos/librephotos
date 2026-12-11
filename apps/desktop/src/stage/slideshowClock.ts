import { useSyncExternalStore } from "react";

export const PROGRESS_STEP_MS = 50;

export function upcoming(count: number, index: number): number[] {
  const out: number[] = [];
  for (let step = 1; step < count; step++) out.push((index + step) % count);
  return out;
}

export function tick(elapsedMs: number, stepMs: number, seconds: number): { elapsedMs: number; progress: number; done: boolean } {
  const total = seconds * 1000;
  const next = elapsedMs + stepMs;
  return { elapsedMs: next, progress: Math.min(next / total, 1), done: next >= total };
}

export const VIDEO_WATCH_STEP_MS = 1000;
export const VIDEO_MAX_MS = 5 * 60 * 1000;
export const VIDEO_STUCK_MIN_MS = 10 * 1000;

export type VideoWatch = { lastTime: number; stillMs: number; playedMs: number };
export type VideoVerdict = "playing" | "stuck" | "tooLong";

export const VIDEO_WATCH_START: VideoWatch = { lastTime: -1, stillMs: 0, playedMs: 0 };

export function watchVideo(
  prev: VideoWatch,
  currentTime: number,
  stepMs: number,
  seconds: number,
): { watch: VideoWatch; verdict: VideoVerdict } {
  const stillMs = currentTime === prev.lastTime ? prev.stillMs + stepMs : 0;
  const watch = { lastTime: currentTime, stillMs, playedMs: prev.playedMs + stepMs };
  if (watch.playedMs >= VIDEO_MAX_MS) return { watch, verdict: "tooLong" };
  if (stillMs >= Math.max(seconds * 1000, VIDEO_STUCK_MIN_MS)) return { watch, verdict: "stuck" };
  return { watch, verdict: "playing" };
}

let progress = 0;
const listeners = new Set<() => void>();

export function setSlideshowProgress(value: number): void {
  const next = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  if (next === progress) return;
  progress = next;
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useSlideshowProgress(): number {
  return useSyncExternalStore(subscribe, () => progress);
}
