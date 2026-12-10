import { useCallback, useEffect, useRef, useState } from "react";
import { hub } from "./database";

export type LiveStore<T> = {
  use(key: string, tables: readonly string[] | null, load: () => Promise<T>): [T, () => void];
  clear(): void;
};

export type LiveCache<T> = Map<string, { value: T; started: number }>;

export function remember<T>(cache: LiveCache<T>, keep: number, key: string, value: T, started: number): void {
  const held = cache.get(key);
  if (held && held.started >= started) return;
  cache.delete(key);
  cache.set(key, { value, started });
  for (const old of cache.keys()) {
    if (cache.size <= keep) break;
    cache.delete(old);
  }
}

export function createLiveStore<T>(initial: T, keep = Number.POSITIVE_INFINITY): LiveStore<T> {
  const cache: LiveCache<T> = new Map();
  let loads = 0;

  function use(key: string, tables: readonly string[] | null, load: () => Promise<T>): [T, () => void] {
    const [value, setValue] = useState<T>(() => cache.get(key)?.value ?? initial);
    const loadRef = useRef(load);
    loadRef.current = load;
    const seq = useRef(0);
    const run = useCallback(() => {
      const mine = ++seq.current;
      const started = ++loads;
      loadRef.current().then(
        v => {
          remember(cache, keep, key, v, started);
          if (mine === seq.current) setValue(v);
        },
        (e: unknown) => console.warn(`[live] ${key}:`, e),
      );
    }, [key]);
    const tableKey = tables === null ? null : tables.join(",");
    useEffect(() => {
      const cached = cache.get(key);
      if (cached !== undefined) setValue(cached.value);
      run();
      const watched = tableKey === null ? null : tableKey.split(",");
      return hub.watch(watched, run);
    }, [key, tableKey, run]);
    return [value, run];
  }

  return { use, clear: () => cache.clear() };
}
