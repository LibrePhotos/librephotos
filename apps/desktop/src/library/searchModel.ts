import { ApiError, type SearchFilters as ServerSearchFilters, type SearchSort as ServerSearchSort } from "@librephotos/api-client/core";
import type { LocalMapBounds, LocalPlaceFilter, LocalSearchFileType, LocalSearchFilter, LocalSearchOrder } from "@librephotos/local-db";
import { formatLocale, t } from "../i18n";
import type { LibraryFile } from "./api";
import { RANGE_FIELDS, isRangeSet, rangeChipLabel, serverRangesOf, type SearchRange, type SearchRangeId } from "./searchRanges";
import type { ServerHit } from "./serverHit";

export type SearchSort = LocalSearchOrder;
export const SEARCH_SORTS: readonly SearchSort[] = ["relevance", "newest", "oldest"];
export const SEARCH_SORT_LABEL = {
  relevance: "photosort.bestmatch",
  newest: "photodisplay.newestFirst",
  oldest: "photodisplay.oldestFirst",
} as const satisfies Record<SearchSort, string>;

export type SearchFileType = LocalSearchFileType;
export const SEARCH_FILE_TYPES: readonly SearchFileType[] = ["image", "video", "raw"];

export type SearchRating = "favorites" | number;

export type SearchPerson = { id: number; name: string; face: string | null };

export type SearchFilters = {
  rating?: SearchRating;
  takenAfter?: string;
  takenBefore?: string;
  make?: string;
  camera?: string;
  lens?: string;
  hasLocation?: boolean;
  fileType?: SearchFileType;
  extension?: string;
  people?: readonly SearchPerson[];
  folder?: string;
  place?: LocalPlaceFilter;
  area?: LocalMapBounds;
  thing?: string;
} & Partial<Record<SearchRangeId, SearchRange>>;

export type SearchFilterKey = keyof SearchFilters;

export const NO_SEARCH_FILTERS: SearchFilters = {};

const rangeKey = (r: SearchRange | undefined): unknown => (isRangeSet(r) ? [r.min ?? null, r.max ?? null] : null);

const FILTER_KEY_PARTS: Record<SearchFilterKey, (f: SearchFilters) => unknown> = {
  rating: f => f.rating,
  takenAfter: f => f.takenAfter,
  takenBefore: f => f.takenBefore,
  make: f => f.make,
  camera: f => f.camera,
  lens: f => f.lens,
  iso: f => rangeKey(f.iso),
  aperture: f => rangeKey(f.aperture),
  focal: f => rangeKey(f.focal),
  focal35: f => rangeKey(f.focal35),
  shutter: f => rangeKey(f.shutter),
  hasLocation: f => f.hasLocation,
  fileType: f => f.fileType,
  extension: f => f.extension,
  people: f => f.people?.map(p => p.id) ?? [],
  folder: f => f.folder,
  place: f => (f.place ? [f.place.country, f.place.region ?? null, f.place.town ?? null] : null),
  area: f => (f.area ? [f.area.south, f.area.west, f.area.north, f.area.east] : null),
  thing: f => f.thing,
};

export const SEARCH_FILTER_KEYS = Object.keys(FILTER_KEY_PARTS).filter((k): k is SearchFilterKey => k in FILTER_KEY_PARTS);

const SEARCH_FILTER_GROUPS: readonly (readonly SearchFilterKey[])[] = [
  ["make"],
  ["camera"],
  ["lens"],
  ...RANGE_FIELDS.map(field => [field.id]),
  ["rating"],
  ["takenAfter", "takenBefore"],
  ["hasLocation"],
  ["fileType"],
  ["extension"],
  ["folder"],
  ["place"],
  ["area"],
  ["thing"],
];

function isSet(f: SearchFilters, key: SearchFilterKey): boolean {
  const range = RANGE_FIELDS.find(r => r.id === key);
  return range ? isRangeSet(f[range.id]) : f[key] !== undefined;
}

export function countSearchFilters(f: SearchFilters): number {
  const groups = SEARCH_FILTER_GROUPS.filter(keys => keys.some(key => isSet(f, key))).length;
  return groups + (f.people?.length ?? 0);
}

export const hasSearchFilters = (f: SearchFilters): boolean => countSearchFilters(f) > 0;

export const needsServer = (f: SearchFilters): boolean => (f.people?.length ?? 0) > 0;

export const localOnly = (f: SearchFilters): boolean => f.folder !== undefined || f.place !== undefined || f.area !== undefined || f.thing !== undefined;

export const placeTitle = (place: LocalPlaceFilter): string => place.town ?? place.country;

const displayThing = (thing: string): string => thing.charAt(0).toLocaleUpperCase() + thing.slice(1);

export function filterRejection(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 400) return null;
  const message = (error.serverMessage ?? "").trim().replace(/\.$/, "");
  return message === "" ? null : message;
}

export function localFilterOf(f: SearchFilters): LocalSearchFilter {
  return {
    rating: f.rating,
    takenAfter: f.takenAfter,
    takenBefore: f.takenBefore,
    make: f.make,
    camera: f.camera,
    lens: f.lens,
    iso: f.iso,
    aperture: f.aperture,
    focal: f.focal,
    focal35: f.focal35,
    shutter: f.shutter,
    hasLocation: f.hasLocation,
    fileType: f.fileType,
    extension: f.extension,
    folder: f.folder,
    place: f.place,
    area: f.area,
    thing: f.thing,
  };
}

export function serverFiltersOf(f: SearchFilters, favoriteMin: number): ServerSearchFilters {
  const people = f.people?.map(p => p.id) ?? [];
  return {
    make: f.make,
    camera: f.camera,
    lens: f.lens,
    ...serverRangesOf(f),
    rating_min: f.rating === "favorites" ? favoriteMin : f.rating,
    taken_after: f.takenAfter,
    taken_before: f.takenBefore,
    has_location: f.hasLocation,
    file_type: f.fileType,
    extension: f.extension,
    person: people.length > 0 ? people : undefined,
  };
}

export const serverSortOf = (sort: SearchSort): ServerSearchSort => sort;

export function filtersKey(f: SearchFilters): string {
  return JSON.stringify(SEARCH_FILTER_KEYS.map(key => FILTER_KEY_PARTS[key](f) ?? null));
}

export type SearchChip = { id: string; label: string; face: string | null; remove(f: SearchFilters): SearchFilters };

const FILE_TYPE_CHIP = {
  image: "searchfilter.chip.filetype.image",
  video: "searchfilter.chip.filetype.video",
  raw: "searchfilter.chip.filetype.raw",
} as const satisfies Record<SearchFileType, string>;

export const FILE_TYPE_LABEL = {
  image: "timelinefilter.media.photos",
  video: "timelinefilter.media.videos",
  raw: "grid.raw",
} as const satisfies Record<SearchFileType, string>;

export function ratingLabel(rating: SearchRating): string {
  if (rating === "favorites") return t("searchfilter.chip.favorites");
  return t("searchfilter.chip.rating", { count: rating });
}

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatDay(day: string, locale?: string): string {
  const m = CALENDAR_DAY.exec(day);
  if (!m) return day;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.toLocaleDateString(locale ?? formatLocale(), { year: "numeric", month: "short", day: "numeric" });
}

function takenLabel(after: string | undefined, before: string | undefined, locale?: string): string | null {
  if (after && before) return t("searchfilter.chip.takenbetween", { after: formatDay(after, locale), before: formatDay(before, locale) });
  if (after) return t("searchfilter.chip.takenafter", { day: formatDay(after, locale) });
  if (before) return t("searchfilter.chip.takenbefore", { day: formatDay(before, locale) });
  return null;
}

export const lastFolder = (folder: string): string => folder.split("/").filter(Boolean).pop() ?? folder;

export function searchChips(f: SearchFilters, locale?: string): SearchChip[] {
  const chips: SearchChip[] = [];
  for (const person of f.people ?? []) {
    chips.push({
      id: `person-${person.id}`,
      label: t("searchfilter.chip.person", { name: person.name }),
      face: person.face,
      remove: g => {
        const rest = (g.people ?? []).filter(p => p.id !== person.id);
        return { ...g, people: rest.length > 0 ? rest : undefined };
      },
    });
  }
  if (f.make !== undefined) chips.push({ id: "make", label: t("searchfilter.chip.make", { value: f.make }), face: null, remove: g => ({ ...g, make: undefined }) });
  if (f.camera !== undefined) chips.push({ id: "camera", label: t("searchfilter.chip.camera", { value: f.camera }), face: null, remove: g => ({ ...g, camera: undefined }) });
  if (f.lens !== undefined) chips.push({ id: "lens", label: t("searchfilter.chip.lens", { value: f.lens }), face: null, remove: g => ({ ...g, lens: undefined }) });
  for (const field of RANGE_FIELDS) {
    const range = f[field.id];
    const label = range === undefined ? null : rangeChipLabel(field, range, locale);
    if (label !== null) chips.push({ id: field.id, label, face: null, remove: g => ({ ...g, [field.id]: undefined }) });
  }
  if (f.rating !== undefined) chips.push({ id: "rating", label: ratingLabel(f.rating), face: null, remove: g => ({ ...g, rating: undefined }) });
  const taken = takenLabel(f.takenAfter, f.takenBefore, locale);
  if (taken !== null) chips.push({ id: "taken", label: taken, face: null, remove: g => ({ ...g, takenAfter: undefined, takenBefore: undefined }) });
  if (f.hasLocation !== undefined) {
    const label = f.hasLocation ? t("searchfilter.chip.withlocation") : t("searchfilter.chip.withoutlocation");
    chips.push({ id: "location", label, face: null, remove: g => ({ ...g, hasLocation: undefined }) });
  }
  if (f.fileType !== undefined) chips.push({ id: "filetype", label: t(FILE_TYPE_CHIP[f.fileType]), face: null, remove: g => ({ ...g, fileType: undefined }) });
  if (f.extension !== undefined) chips.push({ id: "extension", label: t("searchfilter.chip.extension", { value: f.extension }), face: null, remove: g => ({ ...g, extension: undefined }) });
  if (f.folder !== undefined) chips.push({ id: "folder", label: t("searchFilters.folder", { value: lastFolder(f.folder) }), face: null, remove: g => ({ ...g, folder: undefined }) });
  if (f.place !== undefined) chips.push({ id: "place", label: t("search.openedKind.place", { title: placeTitle(f.place) }), face: null, remove: g => ({ ...g, place: undefined }) });
  if (f.area !== undefined) chips.push({ id: "area", label: t("map.inArea"), face: null, remove: g => ({ ...g, area: undefined }) });
  if (f.thing !== undefined) chips.push({ id: "thing", label: t("search.openedKind.thing", { title: displayThing(f.thing) }), face: null, remove: g => ({ ...g, thing: undefined }) });
  return chips;
}

export function addPerson(f: SearchFilters, person: SearchPerson): SearchFilters {
  if (f.people?.some(p => p.id === person.id)) return f;
  return { ...f, people: [...(f.people ?? []), person] };
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dayOf = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export type TakenPreset = "thisyear" | "lastyear" | "last12months";
export const TAKEN_PRESETS = [
  { id: "thisyear", label: "searchfilter.taken.thisyear" },
  { id: "lastyear", label: "searchfilter.taken.lastyear" },
  { id: "last12months", label: "searchfilter.taken.last12months" },
] as const satisfies readonly { id: TakenPreset; label: string }[];

export function takenPreset(id: TakenPreset, now: Date): { takenAfter: string; takenBefore: string | undefined } {
  const year = now.getFullYear();
  switch (id) {
    case "thisyear":
      return { takenAfter: `${year}-01-01`, takenBefore: `${year}-12-31` };
    case "lastyear":
      return { takenAfter: `${year - 1}-01-01`, takenBefore: `${year - 1}-12-31` };
    case "last12months":
      return { takenAfter: dayOf(new Date(year, now.getMonth(), now.getDate() - 365)), takenBefore: undefined };
  }
}

export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function fuzzyMatch(query: string, value: string): boolean {
  const chars = [...foldText(query).replace(/\s/g, "")];
  if (chars.length === 0) return true;
  const target = foldText(value);
  let at = 0;
  for (const c of chars) {
    const found = target.indexOf(c, at);
    if (found < 0) return false;
    at = found + c.length;
  }
  return true;
}

export function mergeResults(
  local: readonly LibraryFile[],
  fromServer: readonly LibraryFile[],
  sort: SearchSort,
  keep: (f: LibraryFile) => boolean,
): LibraryFile[] {
  const merged = new Map<string, LibraryFile>();
  for (const f of local) if (keep(f)) merged.set(f.path, f);
  for (const f of fromServer) if (keep(f) && !merged.has(f.path)) merged.set(f.path, f);
  const list = [...merged.values()];
  if (sort === "relevance") return list;
  const dir = sort === "oldest" ? -1 : 1;
  return list.sort((a, b) => dir * (b.takenMs - a.takenMs) || a.name.localeCompare(b.name));
}

const hitTime = (h: ServerHit): number => {
  const t = h.date ? Date.parse(h.date) : NaN;
  return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
};

export function sortHits(hits: readonly ServerHit[], sort: SearchSort): ServerHit[] {
  if (sort === "relevance") return [...hits];
  const dir = sort === "oldest" ? -1 : 1;
  return [...hits].sort((a, b) => {
    const ta = hitTime(a);
    const tb = hitTime(b);
    if (ta === tb) return 0;
    if (ta === Number.NEGATIVE_INFINITY) return 1;
    if (tb === Number.NEGATIVE_INFINITY) return -1;
    return dir * (tb - ta);
  });
}
