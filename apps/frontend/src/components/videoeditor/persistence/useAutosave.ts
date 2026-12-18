import { useEffect, useRef, useState } from "react";
import { useBeforeUnloadWarning } from "../../../hooks/useBeforeUnloadWarning";
import { useStore } from "../playback/useStore";
import { createAutosave, type Autosave, type SaveDraft } from "./autosave";
import { statusOf, type AutosaveState, type SaveStatus } from "./autosaveState";

export type AutosaveHandle<D> = Readonly<{
  status: SaveStatus;
  state: AutosaveState;
  autosave: Autosave<D>;
}>;

export function useAutosave<D>(save: SaveDraft<D>, version: number): AutosaveHandle<D> {
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  const [autosave] = useState(() => createAutosave<D>({ save: (draft, base) => latest.current(draft, base), version }));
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
