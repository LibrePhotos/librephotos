import { useEffect } from "react";
import { FULL_SCREEN_EDITOR, TRIM_EDITOR } from "../../shortcuts/fullScreenEditor";

export function useTrimEditorMark() {
  useEffect(() => {
    document.body.setAttribute(FULL_SCREEN_EDITOR, TRIM_EDITOR);
    return () => document.body.removeAttribute(FULL_SCREEN_EDITOR);
  }, []);
}
