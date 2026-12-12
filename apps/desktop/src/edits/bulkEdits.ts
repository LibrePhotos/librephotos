import { t } from "../i18n";
import type { FileEntry, LatLon } from "../ipc";
import { trashFile } from "../ipc";
import { runBounded, type BulkOptions, type BulkResult } from "../lib/runBounded";
import { shiftTakenAt } from "../library/dateShift";
import { inPhotoLane, newBulkRun, planPhotoEdit, type EditPlan } from "./photoEdits";

export function favoritePlan(on: boolean): EditPlan {
  return current => {
    if (current.favorite === on) return null;
    return on ? { rating: Math.max(current.rating, current.favoriteMin) } : { rating: 0 };
  };
}

export function ratingPlan(rating: number): EditPlan {
  const value = Math.max(0, Math.min(5, Math.round(rating)));
  return current => (current.rating === value ? null : { rating: value });
}

export function shiftPlan(seconds: number): EditPlan {
  return current => {
    if (current.takenAt === null || seconds === 0) return null;
    const takenAt = shiftTakenAt(current.takenAt, seconds);
    if (takenAt === null) throw new Error(t("editErrors.dateOutOfRange"));
    return { takenAt };
  };
}

export function setDatePlan(takenAt: string): EditPlan {
  return current => (current.takenAt === takenAt ? null : { takenAt });
}

const NEAR = 1e-6;

export const sameLocation = (a: LatLon | null, b: LatLon | null): boolean =>
  a === null || b === null ? a === b : Math.abs(a.lat - b.lat) < NEAR && Math.abs(a.lon - b.lon) < NEAR;

export function locationPlan(location: LatLon, onlyMissing: boolean): EditPlan {
  return current => {
    if (onlyMissing && current.location !== null) return null;
    return sameLocation(current.location, location) ? null : { location };
  };
}

export type LocationChoice = { ready: boolean; located: number; missing: number; mixed: boolean; keepExisting: boolean; count: number };

export function locationChoice(located: number | "failed" | null, total: number, onlyMissing: boolean): LocationChoice {
  const known = typeof located === "number" ? located : 0;
  const missing = total - known;
  const mixed = known > 0 && missing > 0;
  return {
    ready: located !== null,
    located: known,
    missing,
    mixed,
    keepExisting: located !== "failed" ? mixed && onlyMissing : true,
    count: mixed && onlyMissing ? missing : total,
  };
}

export const isEditable = (file: FileEntry) => file.kind !== "video";

export async function bulkEdit<T extends FileEntry>(
  files: readonly T[],
  plan: EditPlan,
  options?: BulkOptions,
): Promise<BulkResult<T>> {
  const run = newBulkRun();
  const result = await runBounded(
    files,
    async file => {
      if (!isEditable(file)) return "skipped";
      const saved = await planPhotoEdit(file, plan, run);
      return saved === null ? "skipped" : "done";
    },
    options,
  );
  const sharedWritten = (file: T) => {
    const storage = run.storage.get(file.path);
    return storage !== undefined && run.written.has(storage);
  };
  const reclaimed = await runBounded(
    result.failed.filter(f => sharedWritten(f.item)).map(f => f.item),
    async file => ((await planPhotoEdit(file, plan, run)) === null ? "skipped" : "done"),
    { workers: options?.workers },
  );
  return {
    ...result,
    done: [...result.done, ...reclaimed.done],
    skipped: [...result.skipped, ...reclaimed.skipped],
    partial: [...result.partial, ...reclaimed.partial],
    failed: [...result.failed.filter(f => !sharedWritten(f.item)), ...reclaimed.failed],
  };
}

export function bulkTrash<T extends FileEntry>(files: readonly T[], options?: BulkOptions): Promise<BulkResult<T>> {
  return runBounded(
    files,
    async file => {
      await inPhotoLane(file.path, () => trashFile(file.path));
      return "done";
    },
    options,
  );
}
