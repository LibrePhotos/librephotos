import type { MovieAutosave } from "./movieAutosave";
import { useLeaveGuard, type LeaveGuard } from "./useLeaveGuard";

export type MovieLeaveGuard = LeaveGuard;

export function useMovieLeaveGuard(autosave: MovieAutosave): MovieLeaveGuard {
  return useLeaveGuard(autosave);
}
