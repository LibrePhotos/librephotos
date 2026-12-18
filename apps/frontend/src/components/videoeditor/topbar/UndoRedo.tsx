import { IconArrowBackUp, IconArrowForwardUp } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { EditorButton } from "../editor/EditorButton";
import { useEditor } from "../editor/EditorContext";

export function UndoRedo({ size = "lg" }: Readonly<{ size?: "lg" | "xl" }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  return (
    <>
      <EditorButton
        label={t("movieEditor.undo")}
        shortcut="Ctrl+Z"
        size={size}
        reason={editor.canUndo ? null : t("movieEditor.nothingToUndo")}
        onClick={editor.commands.undo}
      >
        <IconArrowBackUp size={22} />
      </EditorButton>
      <EditorButton
        label={t("movieEditor.redo")}
        shortcut="Ctrl+Shift+Z"
        size={size}
        reason={editor.canRedo ? null : t("movieEditor.nothingToRedo")}
        onClick={editor.commands.redo}
      >
        <IconArrowForwardUp size={22} />
      </EditorButton>
    </>
  );
}
