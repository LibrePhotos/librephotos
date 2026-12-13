import type { PhotoEditUpdate } from "@librephotos/api-client/core";
import type { EditSession } from "../state/session";

export type EditorPersistenceArgs = Readonly<{
  photoId: string;
  session: EditSession;
  baseVersion: number;
  onSaved: (edit: PhotoEditUpdate) => void;
  onDone: () => void;
}>;

export type EditorPersistence = Readonly<{
  save: (after?: () => void) => void;
  saving: boolean;
  revert: () => void;
  reverting: boolean;
  revertAsked: boolean;
  askRevert: () => void;
  cancelRevert: () => void;
  conflictAsked: boolean;
  overwrite: () => void;
  keepEditing: () => void;
}>;

export type EditorLeaveGuard = Readonly<{
  question: "close" | "navigation" | null;
  requestClose: () => void;
  leave: () => void;
  stay: () => void;
}>;
