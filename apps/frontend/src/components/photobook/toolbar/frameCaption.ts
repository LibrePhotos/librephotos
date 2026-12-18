import {
  PHOTO_BOOK_MAX_ITEMS,
  PHOTO_BOOK_MAX_TEXT,
  type PhotoBookDocument,
  type PhotoBookPhoto,
  type PhotoBookTextItem,
} from "@librephotos/api-client";
import { PHOTO_BOOK_COLOURS } from "../../../theme/palette";
import { replacePage } from "../document/edit";
import { addTextItem, editText, removeItems, textLineMm } from "../document/items";
import { findItem } from "../document/query";
import { fitTextHeight } from "../document/textFit";
import { pageSizeOf, roundMm } from "../layout/sizes";
import { captionFor, type CaptionPart } from "../text/caption";
import type { TextMeasure } from "../text/layout";

export const CAPTION_PARTS: readonly CaptionPart[] = ["date", "place", "caption"];
const CAPTION_PT = 9;
const CAPTION_GAP_MM = 1.5;
const SLACK_MM = 1;

type CaptionPhoto = Pick<PhotoBookPhoto, "taken_at" | "place" | "caption">;
export type FrameCaption = Readonly<{ item: PhotoBookTextItem; parts: readonly CaptionPart[] }>;

const subsetsOf = (parts: readonly CaptionPart[]): CaptionPart[][] =>
  parts.reduce<CaptionPart[][]>((subsets, part) => [...subsets, ...subsets.map(subset => [...subset, part])], [[]]);

function partsWithValue(photo: CaptionPhoto): CaptionPart[] {
  return CAPTION_PARTS.filter(part => captionFor(photo, [part]).length > 0);
}

function partsOfText(photo: CaptionPhoto, text: string): CaptionPart[] | null {
  const candidates = subsetsOf(partsWithValue(photo)).filter(subset => subset.length > 0);
  return candidates.find(subset => captionFor(photo, subset) === text.trim()) ?? null;
}

const looksLikeCaption = (item: PhotoBookTextItem) =>
  item.size === CAPTION_PT && item.font === "sans" && item.colour === PHOTO_BOOK_COLOURS.caption;

export function findCaption(document: PhotoBookDocument, frameId: string, photo: CaptionPhoto): FrameCaption | null {
  const found = findItem(document, frameId);
  if (found === null || found.item.kind !== "photo") return null;
  const frame = found.item;
  const bottom = frame.y + frame.h;
  const reach = Math.max(document.gap, CAPTION_GAP_MM) + SLACK_MM;
  const under = found.page.items.filter((item): item is PhotoBookTextItem => {
    if (item.kind !== "text") return false;
    const below = item.y - bottom;
    return below >= -SLACK_MM && below <= reach && Math.abs(item.x - frame.x) <= SLACK_MM;
  });
  for (const item of under) {
    const parts = partsOfText(photo, item.text);
    if (parts !== null) return { item, parts };
  }
  const typed = under.find(looksLikeCaption);
  return typed === undefined ? null : { item: typed, parts: [] };
}

function roomUnder(document: PhotoBookDocument, frameId: string): PhotoBookDocument {
  const found = findItem(document, frameId);
  if (found === null || found.item.kind !== "photo") return document;
  const frame = found.item;
  const need = CAPTION_GAP_MM + textLineMm(CAPTION_PT);
  const limit = pageSizeOf(document).h - document.margin;
  const over = frame.y + frame.h + need - limit;
  if (over <= 0) return document;
  const h = roundMm(Math.max(frame.h / 2, frame.h - over));
  const items = found.page.items.map(item => (item.id === frameId ? { ...frame, h } : item));
  return replacePage(document, { ...found.page, items });
}

export function setFrameCaptionText(
  document: PhotoBookDocument,
  frameId: string,
  photo: CaptionPhoto,
  typed: string,
  measure: TextMeasure
): PhotoBookDocument {
  const text = Array.from(typed.trim()).slice(0, PHOTO_BOOK_MAX_TEXT).join("");
  const current = findCaption(document, frameId, photo);
  if (text.length === 0) return current === null ? document : removeItems(document, [current.item.id]);
  if (current !== null) {
    if (current.item.text === text) return document;
    return fitTextHeight(editText(document, current.item.id, { text }), current.item.id, measure);
  }
  const found = findItem(document, frameId);
  if (found === null || found.item.kind !== "photo" || found.page.items.length >= PHOTO_BOOK_MAX_ITEMS) {
    return document;
  }
  const roomy = roomUnder(document, frameId);
  const frame = findItem(roomy, frameId)?.item ?? found.item;
  const added = addTextItem(roomy, found.page.id, {
    text,
    size: CAPTION_PT,
    font: "sans",
    align: "left",
    colour: PHOTO_BOOK_COLOURS.caption,
    x: frame.x,
    y: roundMm(frame.y + frame.h + CAPTION_GAP_MM),
    w: frame.w,
  });
  const id = added.ids[0];
  return id === undefined ? document : fitTextHeight(added.document, id, measure);
}

export function setFrameCaption(
  document: PhotoBookDocument,
  frameId: string,
  photo: CaptionPhoto,
  parts: readonly CaptionPart[],
  measure: TextMeasure
): PhotoBookDocument {
  const ordered = CAPTION_PARTS.filter(part => parts.includes(part));
  return setFrameCaptionText(document, frameId, photo, captionFor(photo, ordered), measure);
}
