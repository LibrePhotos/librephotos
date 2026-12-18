import { createContext, useContext } from "react";
import type { BookEditorModel } from "./useBookEditor";

export const BookEditorContext = createContext<BookEditorModel | null>(null);

export function useBook(): BookEditorModel {
  const editor = useContext(BookEditorContext);
  if (editor === null) throw new Error("useBook outside the photo book editor");
  return editor;
}
