export type SaveStatus = "saved" | "saving" | "unsaved" | "failed" | "conflict";

export type AutosaveState = Readonly<{
  revision: number;
  savedRevision: number;
  base: number;
  inFlight: number | null;
  failed: string | null;
  conflict: Readonly<{ stored: number | null }> | null;
}>;

export type AutosaveEvent =
  | Readonly<{ type: "edited" }>
  | Readonly<{ type: "sent" }>
  | Readonly<{ type: "saved"; version: number }>
  | Readonly<{ type: "failed"; code: string }>
  | Readonly<{ type: "conflicted"; stored: number | null }>
  | Readonly<{ type: "replace" }>
  | Readonly<{ type: "reloaded"; version: number }>;

export function initialAutosave(version: number): AutosaveState {
  return { revision: 0, savedRevision: 0, base: version, inFlight: null, failed: null, conflict: null };
}

export function statusOf(state: AutosaveState): SaveStatus {
  if (state.conflict !== null) return "conflict";
  if (state.inFlight !== null) return "saving";
  if (state.revision === state.savedRevision) return "saved";
  return state.failed !== null ? "failed" : "unsaved";
}

export function canSend(state: AutosaveState): boolean {
  return state.inFlight === null && state.conflict === null && state.revision !== state.savedRevision;
}

export function autosaveReducer(state: AutosaveState, event: AutosaveEvent): AutosaveState {
  switch (event.type) {
    case "edited":
      return { ...state, revision: state.revision + 1 };
    case "sent":
      return canSend(state) ? { ...state, inFlight: state.revision, failed: null } : state;
    case "saved":
      if (state.inFlight === null) return state;
      return { ...state, savedRevision: state.inFlight, base: event.version, inFlight: null };
    case "failed":
      return state.inFlight === null ? state : { ...state, inFlight: null, failed: event.code };
    case "conflicted":
      return state.inFlight === null ? state : { ...state, inFlight: null, conflict: { stored: event.stored } };
    case "replace":
      if (state.conflict === null || state.conflict.stored === null) return state;
      return { ...state, base: state.conflict.stored, conflict: null };
    case "reloaded":
      return {
        revision: state.revision,
        savedRevision: state.revision,
        base: event.version,
        inFlight: null,
        failed: null,
        conflict: null,
      };
  }
}
