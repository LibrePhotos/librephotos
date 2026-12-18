import type { MovieDocument, MovieExport } from "@librephotos/api-client";
import type { MovieAutosave } from "../persistence/movieAutosave";

export const exportIsActive = (state: MovieExport["state"]) => state === "queued" || state === "running";

export function exportEnded(before: MovieExport["state"], now: MovieExport["state"]): boolean {
  return exportIsActive(before) && !exportIsActive(now);
}

const CLOSED_LIMIT = 50;

export function showsFailureOnOpen(exported: MovieExport, closed: readonly string[]): boolean {
  return exported.state === "failed" && exported.job_id !== null && !closed.includes(exported.job_id);
}

export function closeFailure(exported: MovieExport, closed: readonly string[]): readonly string[] {
  const job = exported.job_id;
  if (exported.state !== "failed" || job === null || closed.includes(job)) return closed;
  return [...closed, job].slice(-CLOSED_LIMIT);
}

export type SavedMovie = Readonly<{ baseVersion: number; document: MovieDocument }>;

export async function saveForExport(autosave: MovieAutosave, opened: MovieDocument): Promise<SavedMovie | null> {
  if (!(await autosave.flush())) return null;
  return { baseVersion: autosave.state.get().base, document: autosave.draft()?.document ?? opened };
}
