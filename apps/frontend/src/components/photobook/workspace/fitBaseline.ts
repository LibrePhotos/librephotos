import type { AutosaveState } from "../../videoeditor/persistence/autosaveState";

export function fitOnlyEdit(state: AutosaveState): boolean {
  return state.inFlight === null && state.conflict === null && state.revision === state.savedRevision + 1;
}
