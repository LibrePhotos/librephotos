import { createContext, useContext } from "react";
import type { Draft } from "./drafts";

export const BOOK_PANEL_IDS = ["layouts", "photos", "text", "background", "pages", "book"] as const;
export type BookPanelId = (typeof BOOK_PANEL_IDS)[number];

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
  redo: () => void;
};

export const BookViewContext = createContext<BookView | null>(null);

export function useBookView(): BookView {
  const view = useContext(BookViewContext);
  if (view === null) throw new Error("useBookView outside the photo book editor");
  return view;
}
