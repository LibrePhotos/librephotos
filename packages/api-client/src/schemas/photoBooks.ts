import { z } from "zod";
import { UuidString } from "./common";

export const PHOTO_BOOK_SIZES = ["square-21", "square-30", "a4-landscape", "a4-portrait", "letter-landscape"] as const;
export type PhotoBookSize = (typeof PHOTO_BOOK_SIZES)[number];

export const PHOTO_BOOK_PAGE_MM: Readonly<Record<PhotoBookSize, readonly [number, number]>> = {
  "square-21": [210, 210],
  "square-30": [300, 300],
  "a4-landscape": [297, 210],
  "a4-portrait": [210, 297],
  "letter-landscape": [279.4, 215.9],
};

export const PHOTO_BOOK_BLEED_MM = 3;
export const PHOTO_BOOK_MAX_PAGES = 200;
export const PHOTO_BOOK_MAX_ITEMS = 40;
export const PHOTO_BOOK_MAX_TEXT = 2000;
export const PHOTO_BOOK_MAX_DOCUMENT_BYTES = 512 * 1024;
export const PHOTO_BOOK_MAX_PHOTO_IDS = 500;
export const PHOTO_BOOK_FITS = ["fill", "fit"] as const;
export const PHOTO_BOOK_FONTS = ["sans", "serif", "hand"] as const;
export const PHOTO_BOOK_ALIGNS = ["left", "center", "right"] as const;

const between = (min: number, max: number) => z.number().min(min).max(max);
const PhotoBookItemId = z.string().regex(/^[A-Za-z0-9_-]{1,36}$/);
const PhotoBookColour = z.string().regex(/^#[0-9a-f]{6}$/);

const box = {
  x: between(-1000, 1000),
  y: between(-1000, 1000),
  w: between(1, 1000),
  h: between(1, 1000),
};

export const PhotoBookPhotoItem = z.strictObject({
  id: PhotoBookItemId,
  kind: z.literal("photo"),
  ...box,
  photo_id: UuidString.nullable(),
  fit: z.enum(PHOTO_BOOK_FITS),
  focus_x: between(0, 1),
  focus_y: between(0, 1),
  zoom: between(1, 8),
  radius: between(0, 500),
});
export type PhotoBookPhotoItem = z.infer<typeof PhotoBookPhotoItem>;

export const PhotoBookTextItem = z.strictObject({
  id: PhotoBookItemId,
  kind: z.literal("text"),
  ...box,
  text: z.string().max(PHOTO_BOOK_MAX_TEXT),
  font: z.enum(PHOTO_BOOK_FONTS),
  size: between(6, 200),
  colour: PhotoBookColour,
  align: z.enum(PHOTO_BOOK_ALIGNS),
  bold: z.boolean(),
  italic: z.boolean(),
});
export type PhotoBookTextItem = z.infer<typeof PhotoBookTextItem>;

export const PhotoBookItem = z.discriminatedUnion("kind", [PhotoBookPhotoItem, PhotoBookTextItem]);
export type PhotoBookItem = z.infer<typeof PhotoBookItem>;

export const PhotoBookPage = z.strictObject({
  id: PhotoBookItemId,
  background: PhotoBookColour,
  items: PhotoBookItem.array().max(PHOTO_BOOK_MAX_ITEMS),
});
export type PhotoBookPage = z.infer<typeof PhotoBookPage>;

function idsOf(pages: readonly PhotoBookPage[]): string[] {
  return pages.flatMap(page => [page.id, ...page.items.map(item => item.id)]);
}

export const PhotoBookDocument = z
  .strictObject({
    version: z.literal(1),
    size: z.enum(PHOTO_BOOK_SIZES),
    margin: between(0, 50),
    gap: between(0, 30),
    pages: PhotoBookPage.array().min(1).max(PHOTO_BOOK_MAX_PAGES),
  })
  .refine(document => new Set(idsOf(document.pages)).size === idsOf(document.pages).length, {
    error: "page and item ids must be unique in the book",
    path: ["pages"],
  });
export type PhotoBookDocument = z.infer<typeof PhotoBookDocument>;

export const PhotoBookFocus = z.object({ x: between(0, 1), y: between(0, 1) });
export type PhotoBookFocus = z.infer<typeof PhotoBookFocus>;

export const PhotoBookPhoto = z.object({
  image_hash: z.string(),
  thumbnail_version: z.number(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  taken_at: z.string().nullable(),
  place: z.string().nullable(),
  caption: z.string().nullable(),
  available: z.boolean(),
  focus: PhotoBookFocus.nullable(),
});
export type PhotoBookPhoto = z.infer<typeof PhotoBookPhoto>;

export const PhotoBookPhotoMap = z.record(z.string(), PhotoBookPhoto);
export type PhotoBookPhotoMap = z.infer<typeof PhotoBookPhotoMap>;

export const PhotoBookSummary = z.object({
  id: UuidString,
  title: z.string(),
  size: z.enum(PHOTO_BOOK_SIZES),
  page_count: z.number(),
  photo_count: z.number(),
  cover: PhotoBookPage,
  photos: PhotoBookPhotoMap,
  version: z.number(),
  updated_at: z.string(),
});
export type PhotoBookSummary = z.infer<typeof PhotoBookSummary>;

export const PhotoBookListResponse = PhotoBookSummary.array();
export type PhotoBookListResponse = z.infer<typeof PhotoBookListResponse>;

export const PhotoBook = PhotoBookSummary.extend({
  document: PhotoBookDocument,
});
export type PhotoBook = z.infer<typeof PhotoBook>;

export const PhotoBookCreate = z.object({
  title: z.string().min(1).max(200),
  document: PhotoBookDocument,
});
export type PhotoBookCreate = z.infer<typeof PhotoBookCreate>;

export const PhotoBookDuplicate = z.object({
  title: z.string().min(1).max(200).optional(),
});
export type PhotoBookDuplicate = z.infer<typeof PhotoBookDuplicate>;

export const PhotoBookUpdate = z.object({
  title: z.string().min(1).max(200),
  document: PhotoBookDocument,
  base_version: z.number().int().min(0),
});
export type PhotoBookUpdate = z.infer<typeof PhotoBookUpdate>;

export const PhotoBookPhotosRequest = z.object({
  photo_ids: UuidString.array().max(PHOTO_BOOK_MAX_PHOTO_IDS),
});
export type PhotoBookPhotosRequest = z.infer<typeof PhotoBookPhotosRequest>;

export const PhotoBookPhotosResponse = z.object({ photos: PhotoBookPhotoMap });
export type PhotoBookPhotosResponse = z.infer<typeof PhotoBookPhotosResponse>;
