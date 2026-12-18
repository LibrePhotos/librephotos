import type { PhotoBook } from "@librephotos/api-client";
import type { ReactNode } from "react";
import { LeaveModal } from "../../videoeditor/editor/LeaveModal";
import { useEditorLayoutChoice } from "../../videoeditor/editor/useEditorLayoutChoice";
import { useLeaveGuard } from "../../videoeditor/persistence/useLeaveGuard";
import { useCanvasZoom } from "../canvas/zoom";
import { BookEditorContext } from "../editor/EditorContext";
import { useBookEditor } from "../editor/useBookEditor";
import { BookConflictModal } from "./BookConflictModal";
import { BookViewContext } from "./BookViewContext";
import { DesktopLayout } from "./DesktopLayout";
import { PhoneLayout } from "./PhoneLayout";
import { useBookKeys } from "./useBookKeys";
import { useBookViewState } from "./useBookViewState";
import { useFontsFitted } from "./useFontsFitted";

export type BookWorkspaceProps = Readonly<{
  book: PhotoBook;
  reload: () => Promise<PhotoBook | null>;
  onClose: () => void;
}>;

export function BookWorkspace({ book, reload, onClose }: BookWorkspaceProps): ReactNode {
  const editor = useBookEditor(book, reload);
  const layout = useEditorLayoutChoice();
  const view = useBookViewState(editor, layout);
  const zoom = useCanvasZoom();
  const guard = useLeaveGuard(editor.save.autosave);
  useFontsFitted(editor);
  useBookKeys({ editor, view, zoom }, !guard.asking && editor.save.status !== "conflict");
  return (
    <BookEditorContext.Provider value={editor}>
      <BookViewContext.Provider value={view}>
        {layout === "phone" ? (
          <PhoneLayout zoom={zoom} onClose={onClose} />
        ) : (
          <DesktopLayout zoom={zoom} onClose={onClose} />
        )}
        {editor.save.status === "conflict" && <BookConflictModal />}
        <LeaveModal guard={guard} />
      </BookViewContext.Provider>
    </BookEditorContext.Provider>
  );
}
