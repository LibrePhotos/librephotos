import type { MovieDocument } from "@librephotos/api-client";
import { createAutosave, type Autosave, type AutosaveOptions, type SaveDraft } from "./autosave";

export type { SaveOutcome } from "./autosave";

export type MovieDraft = Readonly<{ title: string; document: MovieDocument }>;
export type SaveMovie = SaveDraft<MovieDraft>;
export type MovieAutosave = Autosave<MovieDraft>;

export function createMovieAutosave(options: AutosaveOptions<MovieDraft>): MovieAutosave {
  return createAutosave(options);
}
