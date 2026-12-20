import {
  PHOTO_BOOK_MAX_PAGES,
  type PhotoBookDocument,
  type PhotoBookFocus,
  type PhotoBookItem,
  type PhotoBookPage,
  type PhotoBookSize,
  type PhotoBookTextItem,
} from "@librephotos/api-client";
import { PHOTO_BOOK_COLOURS } from "../../../theme/palette";
import { cutText } from "../document/edit";
import { captionDate, captionYears } from "../text/caption";
import { groupPhotos, type Density, type Group, type GroupPhoto } from "./fillGroups";
import { defaultFocus } from "./focus";
import { bestLayout, emptyFrame, layoutsFor } from "./layouts";
import { seededRandom, seedOf } from "./random";
import { insideBox, pageSizeOf, roundMm, type Box, type Size } from "./sizes";
import { sideOfIndex, type Side } from "./spreads";

export type FillPhoto = Readonly<{
  id: string;
  aspectRatio: number | null;
  takenAt: string | null;
  focus?: PhotoBookFocus | null;
}>;
export type FillOptions = Readonly<{
  size: PhotoBookSize;
  margin: number;
  gap: number;
  density: Density;
  captions: "none" | "date" | "date-place";
  title: string;
  places?: Readonly<Record<string, string>>;
  continuation?: boolean;
}>;
export type FillResult = Readonly<{
  document: PhotoBookDocument;
  placed: number;
  skipped: number;
  titleId: string | null;
}>;

const CAPTION_PT = 9;
const TITLE_PT_PER_MM = 0.2;
const YEARS_PT = 11;

const titlePt = (page: Size) => Math.round(page.w * TITLE_PT_PER_MM);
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

function photoFrame(builder: Builder, box: Box, photo: FillPhoto | undefined, photoId: string): PhotoBookItem {
  return {
    ...emptyFrame(nextId(builder, "f"), box),
    photo_id: photoId,
    ...defaultFocus({ focus: photo?.focus ?? null }),
  };
}

function lastPage(builder: Builder, photo: FillPhoto | undefined, options: FillOptions, years: string): PhotoBookPage {
  const page = pageSizeOf(options);
  const [, margin, caption] = layoutsFor(1, page, options.margin, options.gap);
  const frame = (years.length > 0 ? caption : margin)?.frames[0] ?? insideBox(page, options.margin);
  const items: PhotoBookItem[] = photo === undefined ? [] : [photoFrame(builder, frame, photo, photo.id)];
  if (years.length > 0) {
    const inside = insideBox(page, options.margin);
    const h = roundMm(lineMm(YEARS_PT));
    const room = inside.y + inside.h - (frame.y + frame.h);
    const y = roundMm(frame.y + frame.h + Math.max(0, (room - h) / 2));
    items.push(text(builder, { x: inside.x, y, w: inside.w, h }, { text: years, size: YEARS_PT, align: "center" }));
  }
  return { id: nextId(builder, "p"), background: PHOTO_BOOK_COLOURS.paper, items };
}

function groupPage(
  builder: Builder,
  group: Group,
  options: FillOptions,
  sources: ReadonlyMap<string, FillPhoto>,
  side: Side
): PhotoBookPage {
  const page = pageSizeOf(options);
  const aspects = group.photos.map(photo => photo.aspect);
  const layout = group.alone
    ? layoutsFor(1, page, options.margin, options.gap, side)[0]
    : bestLayout(aspects, page, options.margin, options.gap, ["full-bleed", "caption"], side);
  const items: PhotoBookItem[] = [];
  group.photos.forEach((photo, index) => {
    const frame = layout?.frames[index] ?? insideBox(page, options.margin);
    const caption = group.alone ? "" : captionText(photo, sources, options);
    const room = caption.length > 0 ? lineMm(CAPTION_PT) + 1.5 : 0;
    const box = { ...frame, h: roundMm(frame.h - room) };
    items.push(photoFrame(builder, box, sources.get(photo.id), photo.id));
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
  const bleed = layoutsFor(1, page, options.margin, options.gap, "right")[0];
  if (photo !== undefined && bleed?.frames[0] !== undefined) {
    items.push(photoFrame(builder, bleed.frames[0], photo, photo.id));
  }
  const title = options.title.trim();
  if (title.length > 0) {
    const size = titlePt(page);
    const h = roundMm(lineMm(size));
    const inside = insideBox(page, Math.max(options.margin, 12));
    const box = { x: inside.x, y: roundMm(inside.y + inside.h - h), w: inside.w, h };
    const colour = photo === undefined ? PHOTO_BOOK_COLOURS.ink : PHOTO_BOOK_COLOURS.onPhoto;
    items.push(text(builder, box, { text: cutText(title), font: "serif", size, colour, bold: true }));
  }
  return { id: nextId(builder, "p"), background: PHOTO_BOOK_COLOURS.paper, items };
}

function innerPages(
  builder: Builder,
  groups: readonly Group[],
  options: FillOptions,
  sources: ReadonlyMap<string, FillPhoto>,
  years: string
): PhotoBookPage[] {
  return groups.map((group, index) => {
    const single = group.photos[0];
    if (group.last === true && single !== undefined && options.continuation !== true)
      return lastPage(builder, sources.get(single.id), options, years);
    return groupPage(builder, group, options, sources, sideOfIndex(index + 1));
  });
}

export function fillBook(photos: readonly FillPhoto[], options: FillOptions): FillResult {
  const page = pageSizeOf(options);
  const ordered = byDate(photos);
  const cover = options.continuation === true ? undefined : coverPhoto(ordered, page);
  const inner = ordered.filter(photo => photo !== cover);
  const random = seededRandom(seedOf(ordered.map(photo => photo.id)));
  const fitting = groupPhotos(
    inner.map(photo => ({ id: photo.id, aspect: aspectOf(photo) })),
    options.density,
    page.w / page.h,
    random,
    PHOTO_BOOK_MAX_PAGES - 1
  );
  const placed = fitting.reduce((sum, group) => sum + group.photos.length, cover === undefined ? 0 : 1);
  const sources = new Map(ordered.map(photo => [photo.id, photo]));
  const years = captionYears(ordered.map(photo => photo.takenAt));
  const builder: Builder = { next: 0 };
  const coverOnly = coverPage(builder, cover, options);
  const insides = innerPages(builder, fitting, options, sources, years);
  const pages = options.continuation === true && insides.length > 0 ? insides : [coverOnly, ...insides];
  const document: PhotoBookDocument = {
    version: 1,
    size: options.size,
    margin: options.margin,
    gap: options.gap,
    pages,
  };
  const title = coverOnly.items.find(item => item.kind === "text");
  return { document, placed, skipped: photos.length - placed, titleId: title?.id ?? null };
}
