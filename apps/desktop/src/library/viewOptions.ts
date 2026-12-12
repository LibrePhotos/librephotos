import { LIBRARY_MEDIA, LIBRARY_ORDERS, NO_LIBRARY_FILTER, type LibraryFilter, type LibraryMedia, type LibraryOrder } from "@librephotos/local-db";
import { formatLocale, t } from "../i18n";

export type { LibraryFilter, LibraryMedia, LibraryOrder };
export { LIBRARY_ORDERS, NO_LIBRARY_FILTER };

export const MIN_PHOTO_SIZE = 0.25;
export const MAX_PHOTO_SIZE = 3;
export const PHOTO_SIZE_STEP = 0.05;
export const DEFAULT_PHOTO_SIZE = 1;

export const ORDER_LABEL = {
  newest: "photodisplay.newestFirst",
  oldest: "photodisplay.oldestFirst",
  largest: "photosort.largestfirst",
  smallest: "photosort.smallestfirst",
} as const satisfies Record<LibraryOrder, string>;

export const isSizeOrder = (order: LibraryOrder): boolean => order === "largest" || order === "smallest";

export const isLibraryOrder = (v: unknown): v is LibraryOrder => LIBRARY_ORDERS.some(o => o === v);
export const isLibraryMedia = (v: unknown): v is LibraryMedia => LIBRARY_MEDIA.some(m => m === v);

export function parseOrder(raw: string | null): LibraryOrder {
  return isLibraryOrder(raw) ? raw : "newest";
}

export function clampPhotoSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PHOTO_SIZE;
  const stepped = Math.round(value / PHOTO_SIZE_STEP) * PHOTO_SIZE_STEP;
  return Math.min(MAX_PHOTO_SIZE, Math.max(MIN_PHOTO_SIZE, Number(stepped.toFixed(2))));
}

export function parsePhotoSize(raw: string | null): number {
  if (raw === null || raw.trim() === "") return DEFAULT_PHOTO_SIZE;
  return clampPhotoSize(Number(raw));
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function parseFilter(raw: string | null): LibraryFilter {
  if (!raw) return NO_LIBRARY_FILTER;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return NO_LIBRARY_FILTER;
  }
  if (!isRecord(value)) return NO_LIBRARY_FILTER;
  return {
    media: isLibraryMedia(value.media) ? value.media : "all",
    favorites: value.favorites === true,
    raw: value.raw === true,
  };
}

export const filterJson = (filter: LibraryFilter): string =>
  JSON.stringify({ media: filter.media, favorites: filter.favorites, raw: filter.raw });

export const sameFilter = (a: LibraryFilter, b: LibraryFilter): boolean =>
  a.media === b.media && a.favorites === b.favorites && a.raw === b.raw;

export function countActiveFilters(filter: LibraryFilter): number {
  return (filter.media !== "all" ? 1 : 0) + (filter.favorites ? 1 : 0) + (filter.raw ? 1 : 0);
}

export function describeFilter(filter: LibraryFilter): string {
  const parts: string[] = [];
  if (filter.media === "photos") parts.push(t("timelinefilter.summary.photos"));
  if (filter.media === "videos") parts.push(t("timelinefilter.summary.videos"));
  if (filter.favorites) parts.push(t("viewOptions.favouritesOnly"));
  if (filter.raw) parts.push(t("viewOptions.rawOnly"));
  if (parts.length === 0) return t("timelinefilter.summary.everything");
  return new Intl.ListFormat(formatLocale(), { style: "long", type: "unit" }).format(parts);
}

export const filterKey = (filter: LibraryFilter): string => `${filter.media}|${filter.favorites ? 1 : 0}|${filter.raw ? 1 : 0}`;

export function formatVideoTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
