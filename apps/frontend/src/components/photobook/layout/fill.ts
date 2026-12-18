import {
  PHOTO_BOOK_MAX_PAGES,
  type PhotoBookDocument,
  type PhotoBookItem,
  type PhotoBookPage,
  type PhotoBookSize,
  type PhotoBookTextItem,
} from "@librephotos/api-client";
import { PHOTO_BOOK_COLOURS } from "../../../theme/palette";
import { captionDate, captionYears } from "../text/caption";
import { groupPhotos, type Density, type Group, type GroupPhoto } from "./fillGroups";
import { bestLayout, emptyFrame, layoutsFor } from "./layouts";
import { seededRandom, seedOf } from "./random";
import { insideBox, pageSizeOf, roundMm, type Box, type Size } from "./sizes";

export type FillPhoto = Readonly<{ id: string; aspectRatio: number | null; takenAt: string | null }>;
export type FillOptions = Readonly<{
  size: PhotoBookSize;
  margin: number;
  gap: number;
  density: Density;
  captions: "none" | "date" | "date-place";
  title: string;
  places?: Readonly<Record<string, string>>;
}>;
export type FillResult = Readonly<{ document: PhotoBookDocument; placed: number; skipped: number }>;

const CAPTION_PT = 9;
const TITLE_PT = 36;
const YEARS_PT = 11;
const lineMm = (pt: number) => ((pt * 25.4) / 72) * 1.3;

type Builder = { next: number };
const nextId = (builder: Builder, prefix: string) => `${prefix}${++builder.next}`;

function text(builder: Builder, box: Box, patch: Partial<PhotoBookTextItem>): PhotoBookTextItem {
  return {
    id: nextId(builder, "t"),
    kind: "text",
    ...box,
    text: "",
    font: "sans",
    size: CAPTION_PT,
    colour: PHOTO_BOOK_COLOURS.caption,
    align: "left",
    bold: false,
    italic: false,
    ...patch,
  };
}

function byDate(photos: readonly FillPhoto[]): FillPhoto[] {
  return photos
    .map((photo, index) => ({ photo, index }))
    .sort((a, b) => {
      const at = a.photo.takenAt;
      const bt = b.photo.takenAt;
      if (at === bt) return a.index - b.index;
      if (at === null) return 1;
      if (bt === null) return -1;
      return at < bt ? -1 : 1;
    })
    .map(entry => entry.photo);
}

const aspectOf = (photo: FillPhoto) => (photo.aspectRatio !== null && photo.aspectRatio > 0 ? photo.aspectRatio : 1.5);

function coverPhoto(photos: readonly FillPhoto[], page: Size): FillPhoto | undefined {
  const pageAspect = page.w / page.h;
  const candidates = photos.slice(0, 12);
  let best = candidates[0];
  let bestScore = Infinity;
  for (const photo of candidates) {
    const score = Math.abs(Math.log(aspectOf(photo) / pageAspect));
    if (score < bestScore - 1e-9) {
      best = photo;
      bestScore = score;
    }
  }
  return best;
}

function captionText(photo: GroupPhoto, sources: ReadonlyMap<string, FillPhoto>, options: FillOptions): string {
  if (options.captions === "none") return "";
  const date = captionDate(sources.get(photo.id)?.takenAt ?? null);
  const place = options.captions === "date-place" ? (options.places?.[photo.id] ?? "") : "";
  return [date, place.trim()].filter(part => part.length > 0).join(" · ");
}

function groupPage(
  builder: Builder,
  group: Group,
  options: FillOptions,
  sources: ReadonlyMap<string, FillPhoto>
): PhotoBookPage {
  const page = pageSizeOf(options);
  const aspects = group.photos.map(photo => photo.aspect);
  const layout = group.alone
    ? layoutsFor(1, page, options.margin, options.gap)[0]
    : bestLayout(aspects, page, options.margin, options.gap, ["full-bleed", "caption"]);
  const items: PhotoBookItem[] = [];
  group.photos.forEach((photo, index) => {
    const frame = layout?.frames[index] ?? insideBox(page, options.margin);
    const caption = group.alone ? "" : captionText(photo, sources, options);
    const room = caption.length > 0 ? lineMm(CAPTION_PT) + 1.5 : 0;
    const box = { ...frame, h: roundMm(frame.h - room) };
    items.push({ ...emptyFrame(nextId(builder, "f"), box), photo_id: photo.id });
    if (caption.length > 0) {
      const captionBox = { x: box.x, y: roundMm(box.y + box.h + 1.5), w: box.w, h: roundMm(lineMm(CAPTION_PT)) };
      items.push(text(builder, captionBox, { text: caption }));
    }
  });
  return { id: nextId(builder, "p"), background: PHOTO_BOOK_COLOURS.paper, items };
}

function coverPage(builder: Builder, photo: FillPhoto | undefined, options: FillOptions): PhotoBookPage {
  const page = pageSizeOf(options);
  const items: PhotoBookItem[] = [];
  const bleed = layoutsFor(1, page, options.margin, options.gap)[0];
  if (photo !== undefined && bleed?.frames[0] !== undefined) {
    items.push({ ...emptyFrame(nextId(builder, "f"), bleed.frames[0]), photo_id: photo.id });
  }
  const title = options.title.trim();
  if (title.length > 0) {
    const h = roundMm(lineMm(TITLE_PT));
    const inside = insideBox(page, Math.max(options.margin, 12));
    const box = { x: inside.x, y: roundMm(inside.y + inside.h - h), w: inside.w, h };
    const colour = photo === undefined ? PHOTO_BOOK_COLOURS.ink : PHOTO_BOOK_COLOURS.onPhoto;
    items.push(text(builder, box, { text: title.slice(0, 2000), font: "serif", size: TITLE_PT, colour, bold: true }));
  }
  return { id: nextId(builder, "p"), background: PHOTO_BOOK_COLOURS.paper, items };
}

function backPage(builder: Builder, photos: readonly FillPhoto[], options: FillOptions): PhotoBookPage {
  const page = pageSizeOf(options);
  const years = captionYears(photos.map(photo => photo.takenAt));
  const items: PhotoBookItem[] = [];
  if (years.length > 0) {
    const h = roundMm(lineMm(YEARS_PT));
    const inside = insideBox(page, options.margin);
    const box = { x: inside.x, y: roundMm(inside.y + inside.h - h), w: inside.w, h };
    items.push(text(builder, box, { text: years, size: YEARS_PT, align: "center" }));
  }
  return { id: nextId(builder, "p"), background: PHOTO_BOOK_COLOURS.paper, items };
}

export function fillBook(photos: readonly FillPhoto[], options: FillOptions): FillResult {
  const page = pageSizeOf(options);
  const ordered = byDate(photos);
  const cover = coverPhoto(ordered, page);
  const inner = ordered.filter(photo => photo !== cover);
  const random = seededRandom(seedOf(ordered.map(photo => photo.id)));
  const groups = groupPhotos(
    inner.map(photo => ({ id: photo.id, aspect: aspectOf(photo) })),
    options.density,
    page.w / page.h,
    random
  );
  const fitting = groups.slice(0, PHOTO_BOOK_MAX_PAGES - 2);
  const placed = fitting.reduce((sum, group) => sum + group.photos.length, cover === undefined ? 0 : 1);
  const sources = new Map(ordered.map(photo => [photo.id, photo]));
  const builder: Builder = { next: 0 };
  const pages = [
    coverPage(builder, cover, options),
    ...fitting.map(group => groupPage(builder, group, options, sources)),
  ];
  if (ordered.length > 0) pages.push(backPage(builder, ordered, options));
  const document: PhotoBookDocument = {
    version: 1,
    size: options.size,
    margin: options.margin,
    gap: options.gap,
    pages,
  };
  return { document, placed, skipped: photos.length - placed };
}
