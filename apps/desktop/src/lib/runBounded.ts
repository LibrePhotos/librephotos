import { t } from "../i18n";
export function reasonOf(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return t("errors.unknown");
}

export class PartialFailure extends Error {}

export const BULK_WORKERS = 2;

export type BulkOutcome = "done" | "skipped";
export type BulkProgress = { finished: number; total: number; label?: string };
export type BulkFailure<T> = { item: T; error: string };
export type BulkResult<T> = {
  done: T[];
  skipped: T[];
  failed: BulkFailure<T>[];
  partial: BulkFailure<T>[];
  pending: T[];
  stopped: boolean;
  total: number;
};

export type BulkOptions = {
  workers?: number;
  onProgress?(progress: BulkProgress): void;
  shouldStop?(): boolean;
};

export function emptyResult<T>(total: number): BulkResult<T> {
  return { done: [], skipped: [], failed: [], partial: [], pending: [], stopped: false, total };
}

export async function runBounded<T>(
  items: readonly T[],
  work: (item: T) => Promise<BulkOutcome>,
  { workers = BULK_WORKERS, onProgress, shouldStop }: BulkOptions = {},
): Promise<BulkResult<T>> {
  const result = emptyResult<T>(items.length);
  let next = 0;
  let finished = 0;
  const lane = async () => {
    for (;;) {
      if (next >= items.length) return;
      if (shouldStop?.()) {
        result.stopped = true;
        return;
      }
      const item = items[next++];
      if (item === undefined) continue;
      try {
        const outcome = await work(item);
        (outcome === "done" ? result.done : result.skipped).push(item);
      } catch (err) {
        (err instanceof PartialFailure ? result.partial : result.failed).push({ item, error: reasonOf(err) });
      }
      finished++;
      onProgress?.({ finished, total: items.length });
    }
  };
  const count = Math.max(1, Math.min(workers, items.length));
  await Promise.all(Array.from({ length: count }, lane));
  result.pending = items.slice(next);
  return result;
}
