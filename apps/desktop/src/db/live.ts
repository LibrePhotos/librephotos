import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

export type Spaced = { wake(): void; stop(): void };

export function spaced(load: () => Promise<unknown>, gapMs: number, now: () => number = Date.now): Spaced {
  let busy = false;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = Number.NEGATIVE_INFINITY;
  const wake = (): void => {
    if (busy || timer !== null) {
      dirty = true;
      return;
    }
    const wait = last + gapMs - now();
    if (wait > 0) {
      timer = setTimeout(() => {
        timer = null;
        wake();
      }, wait);
      return;
    }
    busy = true;
    dirty = false;
    last = now();
    void load()
      .catch(() => undefined)
      .finally(() => {
        busy = false;
        if (dirty) wake();
      });
  };
  return {
    wake,
    stop: () => {
      dirty = false;
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}

export function createLiveStore<T>(initial: T, keep = Number.POSITIVE_INFINITY, gapMs = 0): LiveStore<T> {
  const cache: LiveCache<T> = new Map();
  let loads = 0;

  function use(key: string, tables: readonly string[] | null, load: () => Promise<T>): [T, () => void] {
    const [value, setValue] = useState<T>(() => cache.get(key)?.value ?? initial);
    const loadRef = useRef(load);
    loadRef.current = load;
    const seq = useRef(0);
    const fetchValue = useCallback(() => {
      const mine = ++seq.current;
      const started = ++loads;
      return loadRef.current().then(
        v => {
          remember(cache, keep, key, v, started);
          if (mine === seq.current) setValue(v);
        },
        (e: unknown) => console.warn(`[live] ${key}:`, e),
      );
    }, [key]);
    const gate = useMemo(() => (gapMs > 0 ? spaced(fetchValue, gapMs) : null), [fetchValue]);
    const run = useCallback(() => {
      if (gate) gate.wake();
      else void fetchValue();
    }, [gate, fetchValue]);
    const tableKey = tables === null ? null : tables.join(",");
    useEffect(() => {
      const cached = cache.get(key);
      if (cached !== undefined) setValue(cached.value);
      run();
      const watched = tableKey === null ? null : tableKey.split(",");
      const unwatch = hub.watch(watched, run);
      return () => {
        unwatch();
        gate?.stop();
      };
    }, [key, tableKey, run, gate]);
    return [value, run];
  }

  return { use, clear: () => cache.clear() };
}
