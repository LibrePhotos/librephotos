import { useEffect, useRef, useState } from "react";
import { useBeforeUnloadWarning } from "../../../hooks/useBeforeUnloadWarning";
import { useStore } from "../playback/useStore";
import { statusOf, type AutosaveState, type SaveStatus } from "./autosaveState";
import { createMovieAutosave, type MovieAutosave, type SaveMovie } from "./movieAutosave";

export type MovieAutosaveHandle = Readonly<{
  status: SaveStatus;
  state: AutosaveState;
  autosave: MovieAutosave;
}>;

export function useMovieAutosave(save: SaveMovie, version: number): MovieAutosaveHandle {
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  const [autosave] = useState(() =>
    createMovieAutosave({ save: (draft, base) => latest.current(draft, base), version })
  );
  const state = useStore(autosave.state);
  const status = statusOf(state);
  useBeforeUnloadWarning(status !== "saved");
  useEffect(
    () => () => {
      void autosave.flush().finally(() => autosave.dispose());
    },
    [autosave]
  );
  return { status, state, autosave };
}
