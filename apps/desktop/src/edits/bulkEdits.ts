import type { FileEntry } from "../ipc";
import { trashFile } from "../ipc";
import { runBounded, type BulkOptions, type BulkResult } from "../lib/runBounded";
import { shiftTakenAt } from "../library/dateShift";
import { inPhotoLane, planPhotoEdit, type EditPlan } from "./photoEdits";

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
    if (takenAt === null) throw new Error("the new date would be outside the years 1 to 9999");
    return { takenAt };
  };
}

export function setDatePlan(takenAt: string): EditPlan {
  return current => (current.takenAt === takenAt ? null : { takenAt });
}

export const isEditable = (file: FileEntry) => file.kind !== "video";

export function bulkEdit<T extends FileEntry>(
  files: readonly T[],
  plan: EditPlan,
  options?: BulkOptions,
): Promise<BulkResult<T>> {
  return runBounded(
    files,
    async file => {
      if (!isEditable(file)) return "skipped";
      return (await planPhotoEdit(file, plan)) === null ? "skipped" : "done";
    },
    options,
  );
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
