import { useSyncExternalStore } from "react";
import type { PackStatus } from "../ipc";

export const SMART_PACK = "smart-search";

export type SmartState = { enabled: boolean; pack: PackStatus | null; failed: string | null };

let state: SmartState = { enabled: false, pack: null, failed: null };
let run = 0;
const listeners = new Set<() => void>();

const publish = (next: SmartState): void => {
  state = next;
  for (const l of listeners) l();
};

export const smartState = (): SmartState => state;

export const smartReady = (): boolean => state.enabled && state.pack?.state === "ready";

export const smartRun = (): number => run;

export function setSmartEnabled(enabled: boolean): void {
  if (!enabled) run += 1;
  if (state.enabled !== enabled) publish({ ...state, enabled, failed: enabled ? state.failed : null });
}

export function setPackStatus(pack: PackStatus | null): void {
  if (pack !== null && pack.id !== SMART_PACK) return;
  publish({ ...state, pack });
}

export function setSmartFailed(failed: string | null): void {
  if (state.failed !== failed) publish({ ...state, failed });
}

export function onSmartChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useSmartState = (): SmartState => useSyncExternalStore(onSmartChange, smartState);
