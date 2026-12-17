import type { MovieDocument, MovieExport } from "@librephotos/api-client";
import type { MovieAutosave } from "../persistence/movieAutosave";

export const exportIsActive = (state: MovieExport["state"]) => state === "queued" || state === "running";

export function exportEnded(before: MovieExport["state"], now: MovieExport["state"]): boolean {
  return exportIsActive(before) && !exportIsActive(now);
}

export type SavedMovie = Readonly<{ baseVersion: number; document: MovieDocument }>;

export async function saveForExport(autosave: MovieAutosave, opened: MovieDocument): Promise<SavedMovie | null> {
  if (!(await autosave.flush())) return null;
  return { baseVersion: autosave.state.get().base, document: autosave.draft()?.document ?? opened };
}
