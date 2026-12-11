function messageOf(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return "Unknown error";
}

export const BULK_WORKERS = 2;

export type BulkOutcome = "done" | "skipped";
export type BulkProgress = { finished: number; total: number };
export type BulkFailure<T> = { item: T; error: string };
export type BulkResult<T> = {
  done: T[];
  skipped: T[];
  failed: BulkFailure<T>[];
  stopped: boolean;
  total: number;
};

export type BulkOptions = {
  workers?: number;
  onProgress?(progress: BulkProgress): void;
  shouldStop?(): boolean;
};

export async function runBounded<T>(
  items: readonly T[],
  work: (item: T) => Promise<BulkOutcome>,
  { workers = BULK_WORKERS, onProgress, shouldStop }: BulkOptions = {},
): Promise<BulkResult<T>> {
  const result: BulkResult<T> = { done: [], skipped: [], failed: [], stopped: false, total: items.length };
  let next = 0;
  let finished = 0;
  const lane = async () => {
    for (;;) {
      if (shouldStop?.()) {
        result.stopped = next < items.length;
        return;
      }
      const at = next++;
      if (at >= items.length) return;
      const item = items[at];
      if (item === undefined) continue;
      try {
        const outcome = await work(item);
        (outcome === "done" ? result.done : result.skipped).push(item);
      } catch (err) {
        result.failed.push({ item, error: messageOf(err) });
      }
      finished++;
      onProgress?.({ finished, total: items.length });
    }
  };
  const count = Math.max(1, Math.min(workers, items.length));
  await Promise.all(Array.from({ length: count }, lane));
  return result;
}
