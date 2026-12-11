import { PHOTOS_VIEWS, type PhotosView } from "@librephotos/local-db";
import type { LibraryFile, Memory } from "./api";
import { t } from "../i18n";
import { formatDate } from "../lib/format";
import { dayKey } from "./dates";

export type { PhotosView };
export { PHOTOS_VIEWS };

export type PhotosPage = PhotosView | "memories";

export const PHOTOS_PAGES: readonly PhotosPage[] = [...PHOTOS_VIEWS, "memories"];

export const isPhotosPage = (v: unknown): v is PhotosPage => PHOTOS_PAGES.some(p => p === v);

export const PAGE_TITLE: Record<PhotosPage, string> = {
  all: "Photos",
  favorites: "Favourite photos",
  videos: "Videos",
  recent: "Recently added",
  undated: "Photos without timestamps",
  memories: "Memories",
};

export const MENU_LABEL: Record<PhotosPage, string> = {
  all: "Photos",
  favorites: "Favourites",
  videos: "Videos",
  recent: "Recently added",
  undated: "Without timestamp",
  memories: "Memories",
};

export const SWITCHER_GROUPS: readonly (readonly PhotosPage[])[] = [
  ["all", "undated"],
  ["recent", "memories"],
  ["favorites", "videos"],
];

export const isFlatView = (view: PhotosView): boolean => view === "undated";

export const hasOrder = (view: PhotosView): boolean => view !== "recent";

export function addedDayKey(file: LibraryFile): number | null {
  if (file.addedMs === null) return null;
  return dayKey(file.addedMs - new Date(file.addedMs).getTimezoneOffset() * 60_000);
}

const MONTH_YEAR: Intl.DateTimeFormatOptions = { month: "long", year: "numeric", timeZone: "UTC" };
const MONTH_DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone: "UTC" };

function isoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

export function memoryTitle(memory: Pick<Memory, "type" | "date" | "yearsAgo">): string {
  const date = isoDate(memory.date);
  if (memory.type === "month_years_ago" && date) return formatDate(date, MONTH_YEAR);
  return t("memories.yearsago", { count: memory.yearsAgo });
}

export function memoryDetails(memory: Pick<Memory, "type" | "date">): string | null {
  if (memory.type !== "years_ago") return null;
  const date = isoDate(memory.date);
  return date ? formatDate(date, MONTH_DAY) : null;
}

export const memoryFiles = (memories: readonly Memory[]): LibraryFile[] =>
  memories.flatMap(m => m.files).sort((a, b) => b.takenMs - a.takenMs || b.name.localeCompare(a.name));
