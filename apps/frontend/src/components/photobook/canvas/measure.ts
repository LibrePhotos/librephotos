import { useSyncExternalStore } from "react";
import { sharedMeasure } from "../text/draw";
import type { TextMeasure } from "../text/layout";

const ROUGH_EM = 0.52;
const roughMeasure: TextMeasure = (text, _look, px) => text.length * px * ROUGH_EM;

let measure: TextMeasure | null = null;
let version = 0;
const listeners = new Set<() => void>();

export function bookMeasure(_version = version): TextMeasure {
  if (measure !== null) return measure;
  try {
    measure = sharedMeasure();
  } catch {
    measure = roughMeasure;
  }
  return measure;
}

export function refreshBookMeasure(): void {
  measure = null;
  version += 1;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useMeasureVersion = () => useSyncExternalStore(subscribe, () => version);
