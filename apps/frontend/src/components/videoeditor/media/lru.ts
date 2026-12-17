export type SizedCache<V> = Readonly<{
  get: (key: string) => V | undefined;
  set: (key: string, value: V, bytes: number) => void;
  delete: (key: string) => void;
  clear: () => void;
  bytes: () => number;
  size: () => number;
}>;

type Entry<V> = Readonly<{ value: V; bytes: number }>;

export function createSizedCache<V>(maxBytes: number): SizedCache<V> {
  const entries = new Map<string, Entry<V>>();
  let total = 0;
  const drop = (key: string) => {
    const entry = entries.get(key);
    if (entry === undefined) return;
    entries.delete(key);
    total -= entry.bytes;
  };
  return {
    get: key => {
      const entry = entries.get(key);
      if (entry === undefined) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set: (key, value, bytes) => {
      drop(key);
      if (bytes > maxBytes) return;
      entries.set(key, { value, bytes });
      total += bytes;
      for (const oldest of entries.keys()) {
        if (total <= maxBytes) break;
        drop(oldest);
      }
    },
    delete: drop,
    clear: () => {
      entries.clear();
      total = 0;
    },
    bytes: () => total,
    size: () => entries.size,
  };
}
