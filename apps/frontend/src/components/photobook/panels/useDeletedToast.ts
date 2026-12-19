import type { PhotoBookDocument } from "@librephotos/api-client";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { notification } from "../../../service/notifications";
import { useBook } from "../editor/EditorContext";

const DELETED_TOAST_ID = "photo-book-pages-deleted";

export function undoIfStill(current: () => PhotoBookDocument, after: PhotoBookDocument, undo: () => void): boolean {
  if (current() !== after) return false;
  undo();
  return true;
}

export function useDeletedToast(): (before: PhotoBookDocument, after: PhotoBookDocument) => void {
  const { t } = useTranslation();
  const editor = useBook();
  const latest = useRef(editor.document);
  useEffect(() => {
    latest.current = editor.document;
  });
  const { commands } = editor;
  return (before, after) => {
    const count = before.pages.length - after.pages.length;
    if (count <= 0) return;
    latest.current = after;
    notification.successCounted(
      DELETED_TOAST_ID,
      count,
      total => t("photoBookEditor.panels.pagesDeleted", { count: total }),
      {
        undo: () => Promise.resolve(undoIfStill(() => latest.current, after, commands.undo)),
      }
    );
  };
}
