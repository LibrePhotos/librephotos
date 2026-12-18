import type { PhotoBookDocument } from "@librephotos/api-client";
import { editText, removeItems } from "../document/items";
import { fitTextHeight } from "../document/textFit";
import { bookMeasure } from "./measure";

type DocumentChange = (document: PhotoBookDocument) => PhotoBookDocument;

export function textDraftChange(itemId: string, text: string, stored: string, leave: boolean): DocumentChange | null {
  if (text.trim() === "") return leave ? document => removeItems(document, [itemId]) : null;
  if (text === stored) return null;
  return document => {
    const edited = editText(document, itemId, { text });
    return edited === document ? document : fitTextHeight(edited, itemId, bookMeasure());
  };
}

export function textDraftDirty(draft: string, stored: string): boolean {
  return draft.trim() !== "" && draft !== stored;
}
