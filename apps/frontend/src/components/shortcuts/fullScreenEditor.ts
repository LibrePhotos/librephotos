export const FULL_SCREEN_EDITOR = "data-full-screen-editor";

export const TRIM_EDITOR = "trim";

export function fullScreenEditorOpen(doc: Document = document): boolean {
  return doc.body.hasAttribute(FULL_SCREEN_EDITOR);
}

export function openEditorKind(doc: Document = document): "movie" | "trim" | null {
  const value = doc.body.getAttribute(FULL_SCREEN_EDITOR);
  if (value === null) return null;
  return value === TRIM_EDITOR ? "trim" : "movie";
}
