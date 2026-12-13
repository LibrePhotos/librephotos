import { z } from "zod";

const Reading = z.object({ paths: z.array(z.string()), alone: z.boolean(), suspects: z.array(z.string()) });
type Reading = z.infer<typeof Reading>;

export type ReadingStore = { get(): Promise<string | null>; set(value: string | null): Promise<void> };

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
  let marked = false;
  return {
    async start(): Promise<string | null> {
      const left = parse(await store.get());
      if (left === null) return null;
      marked = true;
      const culprit = left.alone ? (left.paths[0] ?? null) : null;
      suspects = new Set([...left.paths, ...left.suspects]);
      if (culprit !== null) suspects.delete(culprit);
      return culprit;
    },
    next<T extends { uri: string }>(batch: T[]): T[] {
      const suspect = batch.find(row => suspects.has(row.uri));
      return suspect ? [suspect] : batch;
    },
    async reading(rows: readonly { uri: string }[]): Promise<void> {
      const paths = rows.map(r => r.uri);
      const alone = paths.length === 1 && paths.every(p => suspects.has(p));
      marked = true;
      await store.set(JSON.stringify({ paths, alone, suspects: [...suspects] } satisfies Reading));
    },
    read(rows: readonly { uri: string }[]): void {
      for (const row of rows) suspects.delete(row.uri);
    },
    async idle(): Promise<void> {
      if (!marked) return;
      suspects.clear();
      await store.set(null);
      marked = false;
    },
  };
}
