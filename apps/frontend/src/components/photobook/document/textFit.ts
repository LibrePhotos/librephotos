import type { PhotoBookDocument } from "@librephotos/api-client";
import { roundMm } from "../layout/sizes";
import { layoutText, textHeight, type TextMeasure } from "../text/layout";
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

const TITLE_LINES = 3;
const TITLE_MIN_PT = 12;
const TITLE_STEP_PT = 2;

export function fitTitle(document: PhotoBookDocument, itemId: string, measure: TextMeasure): PhotoBookDocument {
  return updateItem(document, itemId, item => {
    if (item.kind !== "text") return item;
    let size = item.size;
    let laid = layoutText({ ...item, size }, measure);
    while (laid.lines.length > TITLE_LINES && size - TITLE_STEP_PT >= TITLE_MIN_PT) {
      size -= TITLE_STEP_PT;
      laid = layoutText({ ...item, size }, measure);
    }
    const h = Math.max(1, roundMm(laid.height));
    return { ...item, size, y: roundMm(item.y + item.h - h), h };
  });
}
