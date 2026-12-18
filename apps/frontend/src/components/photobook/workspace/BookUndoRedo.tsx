import { IconArrowBackUp, IconArrowForwardUp } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EditorButton } from "../../videoeditor/editor/EditorButton";
import { useBook } from "../editor/EditorContext";
import { useBookView } from "./BookViewContext";

export function BookUndoRedo({ size = "lg" }: Readonly<{ size?: "lg" | "xl" }>): ReactNode {
  const { t } = useTranslation();
  const editor = useBook();
  const view = useBookView();
  return (
    <>
      <EditorButton
        label={t("photoBookEditor.undo")}
        shortcut="Ctrl+Z"
        size={size}
        reason={editor.canUndo ? null : t("photoBookEditor.nothingToUndo")}
        onClick={editor.commands.undo}
      >
        <IconArrowBackUp size={22} />
      </EditorButton>
      <EditorButton
        label={t("photoBookEditor.redo")}
        shortcut="Ctrl+Shift+Z"
        size={size}
        reason={editor.canRedo ? null : t("photoBookEditor.nothingToRedo")}
        onClick={view.redo}
      >
        <IconArrowForwardUp size={22} />
      </EditorButton>
    </>
  );
}
