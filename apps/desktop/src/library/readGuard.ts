import { z } from "zod";

const Reading = z.object({
  paths: z.array(z.string()),
  alone: z.boolean(),
  suspects: z.array(z.string()),
  ends: z.record(z.string(), z.number()).default({}),
});
type Reading = z.infer<typeof Reading>;

export type ReadingStore = { get(): Promise<string | null>; set(value: string | null): Promise<void> };

export const MOST_ENDS = 2;

function parse(text: string | null): Reading | null {
  if (text === null || text === "") return null;
  try {
    return Reading.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

export function createReadGuard(store: ReadingStore) {
  let suspects = new Set<string>();
  let ends = new Map<string, number>();
  let marked = false;
  const endsOf = (path: string): number => ends.get(path) ?? 0;
  const save = (paths: string[], alone: boolean): Promise<void> => {
    marked = true;
    return store.set(JSON.stringify({ paths, alone, suspects: [...suspects], ends: Object.fromEntries(ends) } satisfies Reading));
  };
  return {
    async start(): Promise<string[]> {
      const left = parse(await store.get());
      if (left === null) return [];
      suspects = new Set([...left.paths, ...left.suspects]);
      ends = new Map(Object.entries(left.ends));
      if (left.alone) for (const path of left.paths) ends.set(path, endsOf(path) + 1);
      await save([], false);
      const culprits = [...ends.keys()].filter(path => endsOf(path) >= MOST_ENDS);
      for (const path of culprits) {
        suspects.delete(path);
        ends.delete(path);
      }
      return culprits;
    },
    next<T extends { uri: string }>(batch: T[]): T[] {
      const left = batch.filter(row => suspects.has(row.uri));
      const first = left.reduce<T | null>((best, row) => (best === null || endsOf(row.uri) < endsOf(best.uri) ? row : best), null);
      return first === null ? batch : [first];
    },
    async reading(rows: readonly { uri: string }[]): Promise<void> {
      const paths = rows.map(r => r.uri);
      await save(paths, paths.length === 1 && paths.every(p => suspects.has(p)));
    },
    read(rows: readonly { uri: string }[]): void {
      for (const row of rows) {
        suspects.delete(row.uri);
        ends.delete(row.uri);
      }
    },
    async idle(): Promise<void> {
      if (!marked) return;
      suspects.clear();
      ends.clear();
      await store.set(null);
      marked = false;
    },
  };
}
