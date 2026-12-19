export type SizedCache<V> = Readonly<{
  get: (key: string) => V | undefined;
  set: (key: string, value: V, bytes: number) => void;
  delete: (key: string) => void;
  clear: () => void;
  bytes: () => number;
  size: () => number;
}>;

type Entry<V> = Readonly<{ value: V; bytes: number }>;

export function createSizedCache<V>(maxBytes: number, onEvict?: (value: V) => void): SizedCache<V> {
  const entries = new Map<string, Entry<V>>();
  let total = 0;
  const release = (value: V) => {
    if (onEvict === undefined) return;
    for (const other of entries.values()) if (other.value === value) return;
    onEvict(value);
  };
  const drop = (key: string) => {
    const entry = entries.get(key);
    if (entry === undefined) return;
    entries.delete(key);
    total -= entry.bytes;
    release(entry.value);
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
      const before = entries.get(key);
      if (before !== undefined) {
        entries.delete(key);
        total -= before.bytes;
        if (before.value !== value) release(before.value);
      }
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
      const values = new Set([...entries.values()].map(entry => entry.value));
      entries.clear();
      total = 0;
      if (onEvict !== undefined) for (const value of values) onEvict(value);
    },
    bytes: () => total,
    size: () => entries.size,
  };
}
