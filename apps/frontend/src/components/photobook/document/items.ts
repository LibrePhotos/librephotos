import {
  PHOTO_BOOK_MAX_ITEMS,
  type PhotoBookDocument,
  type PhotoBookItem,
  type PhotoBookTextItem,
} from "@librephotos/api-client";
import { PHOTO_BOOK_COLOURS } from "../../../theme/palette";
import { pageSizeOf, roundMm, type Box } from "../layout/sizes";
import { facingPage, sideAtCentre, sideOfIndex } from "../layout/spreads";
import {
  clamp,
  COORDINATE_LIMIT,
  cutText,
  findPage,
  mapItems,
  mapPages,
  MIN_ITEM_MM,
  replacePage,
  updateItem,
} from "./edit";
import { freeId, takenIds } from "./ids";
import { findItem } from "./query";

export type ItemsResult = Readonly<{ document: PhotoBookDocument; ids: readonly string[] }>;

const position = (value: number) => roundMm(clamp(value, -COORDINATE_LIMIT, COORDINATE_LIMIT));
const length = (value: number, min: number) => roundMm(clamp(value, min, COORDINATE_LIMIT));

const TEXT_LINE_HEIGHT = 1.3;
export const textLineMm = (sizePt: number) => ((sizePt * 25.4) / 72) * TEXT_LINE_HEIGHT;

export function addTextItem(
  document: PhotoBookDocument,
  pageId: string,
  partial: Partial<Omit<PhotoBookTextItem, "id" | "kind">> = {}
): ItemsResult {
  const page = findPage(document, pageId);
  if (page === undefined || page.items.length >= PHOTO_BOOK_MAX_ITEMS) return { document, ids: [] };
  const size = pageSizeOf(document);
  const fontSize = clamp(partial.size ?? 24, 6, 200);
  const w = partial.w ?? Math.min(size.w - 2 * document.margin, size.w * 0.6);
  const h = partial.h ?? textLineMm(fontSize);
  const item: PhotoBookTextItem = {
    text: "",
    font: "sans",
    colour: PHOTO_BOOK_COLOURS.ink,
    align: "center",
    bold: false,
    italic: false,
    ...partial,
    id: freeId("t", takenIds(document)),
    kind: "text",
    size: fontSize,
    x: position(partial.x ?? (size.w - w) / 2),
    y: position(partial.y ?? (size.h - h) / 2),
    w: length(w, MIN_ITEM_MM),
    h: length(h, 1),
  };
  return { document: replacePage(document, { ...page, items: [...page.items, item] }), ids: [item.id] };
}

export function removeItems(document: PhotoBookDocument, ids: readonly string[]): PhotoBookDocument {
  const remove = new Set(ids);
  return mapPages(document, page =>
    page.items.some(item => remove.has(item.id))
      ? { ...page, items: page.items.filter(item => !remove.has(item.id)) }
      : page
  );
}

function rehome(document: PhotoBookDocument, itemId: string): PhotoBookDocument {
  const found = findItem(document, itemId);
  if (found === null) return document;
  const pageWidth = pageSizeOf(document).w;
  const side = sideOfIndex(found.pageIndex);
  const offset = side === "left" ? 0 : pageWidth;
  const spreadBox = { x: found.item.x + offset, y: found.item.y, w: found.item.w, h: found.item.h };
  if (sideAtCentre(spreadBox, pageWidth) === side) return document;
  const target = facingPage(document, found.page.id);
  if (target === null || target.items.length >= PHOTO_BOOK_MAX_ITEMS) return document;
  const shift = side === "left" ? -pageWidth : pageWidth;
  const moved: PhotoBookItem = { ...found.item, x: position(found.item.x + shift) };
  return mapPages(document, page => {
    if (page.id === found.page.id) return { ...page, items: page.items.filter(item => item.id !== itemId) };
    if (page.id === target.id) return { ...page, items: [...page.items, moved] };
    return page;
  });
}

export function moveItems(
  document: PhotoBookDocument,
  ids: readonly string[],
  dx: number,
  dy: number
): PhotoBookDocument {
  if (dx === 0 && dy === 0) return document;
  const moved = mapItems(document, new Set(ids), item => ({
    ...item,
    x: position(item.x + dx),
    y: position(item.y + dy),
  }));
  return ids.reduce((current, id) => rehome(current, id), moved);
}

export function resizeItem(document: PhotoBookDocument, id: string, box: Box): PhotoBookDocument {
  return updateItem(document, id, item => {
    const w = length(box.w, MIN_ITEM_MM);
    if (item.kind === "text") return { ...item, x: position(box.x), y: position(box.y), w };
    return { ...item, x: position(box.x), y: position(box.y), w, h: length(box.h, MIN_ITEM_MM) };
  });
}

export type TextPatch = Partial<
  Pick<PhotoBookTextItem, "text" | "font" | "size" | "colour" | "align" | "bold" | "italic" | "h">
>;

export function editText(document: PhotoBookDocument, id: string, patch: TextPatch): PhotoBookDocument {
  return updateItem(document, id, item => {
    if (item.kind !== "text") return item;
    const next = { ...item, ...patch };
    return {
      ...next,
      text: cutText(next.text),
      size: Math.round(clamp(next.size, 6, 200) * 10) / 10,
      colour: /^#[0-9a-f]{6}$/.test(next.colour.toLowerCase()) ? next.colour.toLowerCase() : item.colour,
      h: length(next.h, 1),
    };
  });
}

export type Arrange = "front" | "forward" | "backward" | "back";

export function arrange(document: PhotoBookDocument, id: string, how: Arrange): PhotoBookDocument {
  const found = findItem(document, id);
  if (found === null) return document;
  const rest = found.page.items.filter(item => item.id !== id);
  const target =
    how === "front"
      ? rest.length
      : how === "back"
        ? 0
        : clamp(found.itemIndex + (how === "forward" ? 1 : -1), 0, rest.length);
  if (target === found.itemIndex) return document;
  const items = [...rest.slice(0, target), found.item, ...rest.slice(target)];
  return replacePage(document, { ...found.page, items });
}

const DUPLICATE_OFFSET_MM = 5;

export function duplicateItems(document: PhotoBookDocument, ids: readonly string[]): ItemsResult {
  const taken = takenIds(document);
  const chosen = new Set(ids);
  const added: string[] = [];
  const next = mapPages(document, page => {
    const copies = page.items
      .filter(item => chosen.has(item.id))
      .slice(0, Math.max(0, PHOTO_BOOK_MAX_ITEMS - page.items.length))
      .map((item): PhotoBookItem => ({
        ...item,
        id: freeId(item.kind === "photo" ? "f" : "t", taken),
        x: position(item.x + DUPLICATE_OFFSET_MM),
        y: position(item.y + DUPLICATE_OFFSET_MM),
      }));
    added.push(...copies.map(copy => copy.id));
    return copies.length === 0 ? page : { ...page, items: [...page.items, ...copies] };
  });
  return { document: next, ids: added };
}
