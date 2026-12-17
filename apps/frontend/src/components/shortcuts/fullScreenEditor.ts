export const FULL_SCREEN_EDITOR = "data-full-screen-editor";

export function fullScreenEditorOpen(doc: Document = document): boolean {
  return doc.body.hasAttribute(FULL_SCREEN_EDITOR);
}
