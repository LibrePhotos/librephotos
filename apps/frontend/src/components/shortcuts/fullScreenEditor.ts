export const FULL_SCREEN_EDITOR = "data-full-screen-editor";

export const TRIM_EDITOR = "trim";

export const BOOK_EDITOR = "book";

export const EDITOR_PORTALS = "data-editor-portals";

export function editorPortalHost(doc: Document = document): HTMLElement | undefined {
  return doc.querySelector<HTMLElement>(`[${EDITOR_PORTALS}]`) ?? undefined;
}

export function fullScreenEditorOpen(doc: Document = document): boolean {
  return doc.body.hasAttribute(FULL_SCREEN_EDITOR);
}

export function openEditorKind(doc: Document = document): "movie" | "trim" | "book" | null {
  const value = doc.body.getAttribute(FULL_SCREEN_EDITOR);
  if (value === null) return null;
  if (value === BOOK_EDITOR) return "book";
  return value === TRIM_EDITOR ? "trim" : "movie";
}
