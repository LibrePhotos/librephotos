import type { PhotoBookDocument } from "@librephotos/api-client";
import { textHeight, type TextMeasure } from "../text/layout";
import { mapPages, updateItem } from "./edit";

export function fitTextHeight(document: PhotoBookDocument, itemId: string, measure: TextMeasure): PhotoBookDocument {
  return updateItem(document, itemId, item =>
    item.kind === "text" ? { ...item, h: Math.max(1, textHeight(item, measure)) } : item
  );
}

export function fitTextHeights(document: PhotoBookDocument, measure: TextMeasure): PhotoBookDocument {
  return mapPages(document, page => {
    let changed = false;
    const items = page.items.map(item => {
      if (item.kind !== "text") return item;
      const h = Math.max(1, textHeight(item, measure));
      if (h === item.h) return item;
      changed = true;
      return { ...item, h };
    });
    return changed ? { ...page, items } : page;
  });
}
