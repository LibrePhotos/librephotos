import type { PhotoBook } from "@librephotos/api-client";
import { useMemo, useState, type ReactNode } from "react";
import { LeaveModal } from "../../videoeditor/editor/LeaveModal";
import { useLeaveGuard } from "../../videoeditor/persistence/useLeaveGuard";
import { useCanvasZoom } from "../canvas/zoom";
import { BookEditorContext } from "../editor/EditorContext";
import { useBookEditor } from "../editor/useBookEditor";
import { BookConflictModal } from "./BookConflictModal";
import { BookViewContext } from "./BookViewContext";
import { DesktopLayout } from "./DesktopLayout";
import { createDrafts } from "./drafts";
import { bookLayoutFor, phoneLandscapeFor, useScreen } from "./layoutChoice";
import { PhoneLayout } from "./PhoneLayout";
import { useBookKeys } from "./useBookKeys";
import { useBookViewState } from "./useBookViewState";
import { useDraftsUnload } from "./useDraftsUnload";
import { useFontsFitted } from "./useFontsFitted";

export type BookWorkspaceProps = Readonly<{
  book: PhotoBook;
  reload: () => Promise<PhotoBook | null>;
  onClose: () => void;
}>;

export function BookWorkspace({ book, reload, onClose }: BookWorkspaceProps): ReactNode {
  const editor = useBookEditor(book, reload);
  const screen = useScreen();
  const layout = bookLayoutFor(screen);
  const [drafts] = useState(createDrafts);
  const view = useBookViewState(editor, layout, drafts);
  const zoom = useCanvasZoom();
  const { autosave } = editor.save;
  const { settleDrafts } = view;
  const settled = useMemo(
    () => ({
      flush: () => {
        settleDrafts();
        return autosave.flush();
      },
    }),
    [autosave, settleDrafts]
  );
  const guard = useLeaveGuard(settled);
  useDraftsUnload(drafts, settleDrafts);
  useFontsFitted(editor);
  useBookKeys({ editor, view, zoom }, !guard.asking && editor.save.status !== "conflict");
  return (
    <BookEditorContext.Provider value={editor}>
      <BookViewContext.Provider value={view}>
        {layout === "phone" ? (
          <PhoneLayout zoom={zoom} onClose={onClose} landscape={phoneLandscapeFor(screen)} />
        ) : (
          <DesktopLayout zoom={zoom} onClose={onClose} />
        )}
        {editor.save.status === "conflict" && <BookConflictModal />}
        <LeaveModal guard={guard} />
      </BookViewContext.Provider>
    </BookEditorContext.Provider>
  );
}
