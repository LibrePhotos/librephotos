import { createContext, useContext } from "react";
import type { Draft } from "./drafts";

export type BookPanelId = "layouts" | "photos" | "text" | "background" | "pages" | "book";

export type BookTool = "select" | "replace" | "swap";

export type BookView = {
  layout: "desktop" | "phone";
  panel: BookPanelId | null;
  openPanel: (panel: BookPanelId | null) => void;
  guides: boolean;
  setGuides: (on: boolean) => void;
  tool: BookTool;
  setTool: (tool: BookTool) => void;
  targetPage: string;
  setTargetPage: (pageId: string) => void;
  settleDrafts: () => void;
  registerDraft: (draft: Draft) => () => void;
  undo: () => void;
  redo: () => void;
};

export const BookViewContext = createContext<BookView | null>(null);

export function useBookView(): BookView {
  const view = useContext(BookViewContext);
  if (view === null) throw new Error("useBookView outside the photo book editor");
  return view;
}
