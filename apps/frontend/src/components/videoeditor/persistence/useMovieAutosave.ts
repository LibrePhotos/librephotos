import type { MovieDraft, SaveMovie } from "./movieAutosave";
import { useAutosave, type AutosaveHandle } from "./useAutosave";

export function useMovieAutosave(save: SaveMovie, version: number): AutosaveHandle<MovieDraft> {
  return useAutosave(save, version);
}
