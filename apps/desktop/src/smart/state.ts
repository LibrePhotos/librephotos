import { useSyncExternalStore } from "react";
import type { PackStatus } from "../ipc";

export type FeatureState = { enabled: boolean; pack: PackStatus | null; failed: string | null };

export type PackFeature = {
  id: string;
  state(): FeatureState;
  ready(): boolean;
  runs(): boolean;
  run(): number;
  setEnabled(enabled: boolean): void;
  setPack(pack: PackStatus | null): void;
  setFailed(failed: string | null): void;
  onChange(listener: () => void): () => void;
};

export function createFeature(id: string): PackFeature {
  let state: FeatureState = { enabled: false, pack: null, failed: null };
  let run = 0;
  const listeners = new Set<() => void>();
  const publish = (next: FeatureState): void => {
    state = next;
    for (const l of listeners) l();
  };
  const ready = () => state.enabled && state.pack?.state === "ready";
  return {
    id,
    state: () => state,
    ready,
    runs: () => ready() && state.failed === null,
    run: () => run,
    setEnabled: enabled => {
      if (!enabled) run += 1;
      if (state.enabled !== enabled) publish({ ...state, enabled, failed: enabled ? state.failed : null });
    },
    setPack: pack => {
      if (pack === null || pack.id === id) publish({ ...state, pack });
    },
    setFailed: failed => {
      if (state.failed !== failed) publish({ ...state, failed });
    },
    onChange: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const smartFeature = createFeature("smart-search");
export const textFeature = createFeature("text-in-pictures");

export const useFeature = (feature: PackFeature): FeatureState => useSyncExternalStore(feature.onChange, feature.state);
