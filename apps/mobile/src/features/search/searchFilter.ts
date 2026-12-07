import type { SearchFilters, SearchSort } from "@librephotos/api-client";
import type { PhotoTileRow } from "@librephotos/local-db";

export type MediaChoice = "all" | "image" | "video" | "raw";

export const MEDIA_CHOICES: readonly MediaChoice[] = ["all", "image", "video", "raw"];

export const SEARCH_SORTS: readonly SearchSort[] = ["relevance", "newest", "oldest", "largest", "smallest"];

export const OFFLINE_SORTS: ReadonlySet<SearchSort> = new Set(["newest", "oldest"]);

export const MAX_PEOPLE = 20;

export type TakenPreset = "thisYear" | "lastYear" | "last12Months";

export const TAKEN_PRESETS: readonly TakenPreset[] = ["thisYear", "lastYear", "last12Months"];

export type FilterChip = {
  key: string;
  kind: "person" | "make" | "camera" | "lens" | "rating" | "taken" | "location" | "media" | "similar";
  value?: string;
  remove: (filters: SearchFilters) => SearchFilters;
};

function without(filters: SearchFilters, keys: readonly (keyof SearchFilters)[]): SearchFilters {
  const next: SearchFilters = { ...filters };
  for (const key of keys) delete next[key];
  return next;
}

export function mediaChoice(filters: SearchFilters): MediaChoice {
  return filters.file_type ?? "all";
}

export function withMediaChoice(filters: SearchFilters, choice: MediaChoice): SearchFilters {
  if (choice === "all") return without(filters, ["file_type"]);
  return { ...filters, file_type: choice };
}

export function togglePerson(filters: SearchFilters, id: number): SearchFilters {
  const current = filters.person ?? [];
  if (current.includes(id)) {
    const rest = current.filter((other) => other !== id);
    return rest.length > 0 ? { ...filters, person: rest } : without(filters, ["person"]);
  }
  if (current.length >= MAX_PEOPLE) return filters;
  return { ...filters, person: [...current, id] };
}

export function withValue(filters: SearchFilters, key: "make" | "camera" | "lens", value: string | undefined): SearchFilters {
  if (value === undefined || filters[key] === value) return without(filters, [key]);
  return { ...filters, [key]: value };
}

export function withRating(filters: SearchFilters, rating: number): SearchFilters {
  if (filters.rating_min === rating) return without(filters, ["rating_min"]);
  return { ...filters, rating_min: rating };
}

export function withLocation(filters: SearchFilters, hasLocation: boolean | undefined): SearchFilters {
  if (hasLocation === undefined) return without(filters, ["has_location"]);
  return { ...filters, has_location: hasLocation };
}

export function withTaken(filters: SearchFilters, after: string | undefined, before: string | undefined): SearchFilters {
  const next = without(filters, ["taken_after", "taken_before"]);
  if (after !== undefined) next.taken_after = after;
  if (before !== undefined) next.taken_before = before;
  return next;
}

export function dayString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function dayDate(day: string): Date {
  const [year = 1970, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

export function presetRange(preset: TakenPreset, today: Date): { after: string; before: string | undefined } {
  const year = today.getFullYear();
  if (preset === "thisYear") return { after: `${year}-01-01`, before: `${year}-12-31` };
  if (preset === "lastYear") return { after: `${year - 1}-01-01`, before: `${year - 1}-12-31` };
  const yearAgo = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 365);
  return { after: dayString(yearAgo), before: undefined };
}

export function activePreset(filters: SearchFilters, today: Date): TakenPreset | undefined {
  return TAKEN_PRESETS.find((preset) => {
    const range = presetRange(preset, today);
    return range.after === filters.taken_after && range.before === filters.taken_before;
  });
}

export function filterChips(filters: SearchFilters): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.similar_to !== undefined) {
    chips.push({ key: "similar", kind: "similar", remove: (f) => without(f, ["similar_to"]) });
  }
  for (const id of filters.person ?? []) {
    chips.push({ key: `person-${id}`, kind: "person", value: String(id), remove: (f) => togglePerson(f, id) });
  }
  for (const key of ["make", "camera", "lens"] as const) {
    const value = filters[key];
    if (value !== undefined) chips.push({ key, kind: key, value, remove: (f) => without(f, [key]) });
  }
  if (filters.rating_min !== undefined) {
    chips.push({ key: "rating", kind: "rating", value: String(filters.rating_min), remove: (f) => without(f, ["rating_min"]) });
  }
  if (filters.taken_after !== undefined || filters.taken_before !== undefined) {
    chips.push({ key: "taken", kind: "taken", remove: (f) => without(f, ["taken_after", "taken_before"]) });
  }
  if (filters.has_location !== undefined) {
    chips.push({
      key: "location",
      kind: "location",
      value: filters.has_location ? "with" : "without",
      remove: (f) => without(f, ["has_location"]),
    });
  }
  if (filters.file_type !== undefined) {
    chips.push({ key: "media", kind: "media", value: filters.file_type, remove: (f) => without(f, ["file_type"]) });
  }
  return chips;
}

export function countFilters(filters: SearchFilters): number {
  return filterChips(filters).filter((chip) => chip.kind !== "similar").length;
}

export function hasFilters(filters: SearchFilters): boolean {
  return filterChips(filters).length > 0;
}

export function isRanked(semantic: boolean, term: string, filters: SearchFilters): boolean {
  return (semantic && term.length > 0) || filters.similar_to !== undefined;
}

export function availableSorts(ranked: boolean): readonly SearchSort[] {
  return ranked ? SEARCH_SORTS : SEARCH_SORTS.filter((sort) => sort !== "relevance");
}

export function effectiveSort(chosen: SearchSort | undefined, ranked: boolean): SearchSort {
  if (chosen === undefined) return ranked ? "relevance" : "newest";
  if (chosen === "relevance" && !ranked) return "newest";
  return chosen;
}

export function offlineFilterGaps(filters: SearchFilters): boolean {
  return (
    filters.similar_to !== undefined ||
    filters.person !== undefined ||
    filters.make !== undefined ||
    filters.camera !== undefined ||
    filters.lens !== undefined ||
    filters.rating_min !== undefined ||
    filters.has_location !== undefined ||
    filters.file_type === "raw"
  );
}

function matchesOffline(photo: PhotoTileRow, filters: SearchFilters): boolean {
  if (filters.file_type === "video" && photo.type !== "video") return false;
  if (filters.file_type === "image" && photo.type === "video") return false;
  if (filters.taken_after === undefined && filters.taken_before === undefined) return true;
  if (photo.timestamp === null || !/^\d{4}-\d{2}-\d{2}$/.test(photo.bucket_day)) return false;
  if (filters.taken_after !== undefined && photo.bucket_day < filters.taken_after) return false;
  return !(filters.taken_before !== undefined && photo.bucket_day > filters.taken_before);
}

export function applyOfflineFilters(photos: PhotoTileRow[], filters: SearchFilters, sort: SearchSort): PhotoTileRow[] {
  const kept = photos.filter((photo) => matchesOffline(photo, filters));
  if (sort !== "oldest") return kept;
  return [...kept].sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0) || a.id.localeCompare(b.id));
}
