import { useBlocker } from "@tanstack/react-router";
import type { MovieAutosave } from "./movieAutosave";

export type MovieLeaveGuard = Readonly<{ asking: boolean; stay: () => void; leave: () => void }>;

export function useMovieLeaveGuard(autosave: MovieAutosave): MovieLeaveGuard {
  const blocker = useBlocker({
    shouldBlockFn: async () => !(await autosave.flush()),
    enableBeforeUnload: false,
    withResolver: true,
  });
  const asking = blocker.status === "blocked";
  return {
    asking,
    stay: () => blocker.reset?.(),
    leave: () => blocker.proceed?.(),
  };
}
