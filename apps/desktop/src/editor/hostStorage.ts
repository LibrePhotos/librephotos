import { useCallback, useState } from "react";
import type { z } from "zod";

export const STORAGE_KEYS = {
  editorCopiedLook: "lp:editor.copiedLook.v1",
  editorMode: "lp:editor.mode.v1",
} as const;

type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

export function readStored<T>(key: StorageKey, schema: z.ZodType<T>, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    if (saved === null) return fallback;
    const result = schema.safeParse(JSON.parse(saved));
    return result.success ? result.data : fallback;
  } catch (e) {
    console.warn(`[editor] ${key}:`, e);
    return fallback;
  }
}

export function writeStored(key: StorageKey, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`[editor] ${key}:`, e);
  }
}

export function useStoredState<T>(key: StorageKey, schema: z.ZodType<T>, fallback: T): [T, (change: (previous: T) => T) => void] {
  const [value, setValue] = useState<T>(() => readStored(key, schema, fallback));
  const update = useCallback(
    (change: (previous: T) => T) =>
      setValue(previous => {
        const next = change(previous);
        writeStored(key, next);
        return next;
      }),
    [key],
  );
  return [value, update];
}
