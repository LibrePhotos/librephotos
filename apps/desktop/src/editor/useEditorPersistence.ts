import type { EditorPersistence, EditorPersistenceArgs } from "@librephotos/photo-editor/shell/editorHost";
import { toServerEdit } from "@librephotos/photo-editor/state/session";
import { useRef, useState } from "react";
import { revertPictureEdit, savePictureEdit } from "../edits/pictureEdits";
import { useT } from "../i18n";
import { errorText } from "../lib/infoCache";
import { useEditorPhoto } from "./editorPhoto";
import { notification } from "./hostMessages";

export function useEditorPersistence({ photoId: path, session, baseVersion, onSaved, onDone }: EditorPersistenceArgs): EditorPersistence {
  const t = useT();
  const { stamp, fullSize } = useEditorPhoto();
  const base = useRef(baseVersion);
  const pendingAfter = useRef<() => void>(onDone);
  const [conflict, setConflict] = useState<number | null>(null);
  const [revertAsked, setRevertAsked] = useState(false);
  const [busy, setBusy] = useState<"saving" | "reverting" | null>(null);

  const send = async (after: () => void): Promise<void> => {
    const edit = toServerEdit(session);
    pendingAfter.current = after;
    setBusy("saving");
    try {
      const saved = await savePictureEdit(path, stamp, base.current, edit, fullSize);
      if (saved.status === "movedOn") {
        setConflict(saved.version);
        return;
      }
      if (saved.status === "fileChanged") {
        notification.error(t("editor.fileChanged"));
        return;
      }
      base.current = saved.version;
      onSaved(edit);
      notification.success(t("editor.saved"));
      after();
    } catch (err) {
      notification.error(t("editor.saveFailed", { error: errorText(err) }));
    } finally {
      setBusy(null);
    }
  };

  const overwrite = () => {
    if (conflict === null) return;
    base.current = conflict;
    setConflict(null);
    void send(pendingAfter.current);
  };

  const revert = async (): Promise<void> => {
    setBusy("reverting");
    try {
      await revertPictureEdit(path);
      setRevertAsked(false);
      notification.success(t("editor.reverted"));
      onDone();
    } catch (err) {
      notification.error(t("editor.revertFailed", { error: errorText(err) }));
    } finally {
      setBusy(null);
    }
  };

  return {
    save: (after: () => void = onDone) => void send(after),
    saving: busy === "saving",
    revert: () => void revert(),
    reverting: busy === "reverting",
    revertAsked,
    askRevert: () => setRevertAsked(true),
    cancelRevert: () => setRevertAsked(false),
    conflictAsked: conflict !== null,
    overwrite,
    keepEditing: () => setConflict(null),
  };
}
