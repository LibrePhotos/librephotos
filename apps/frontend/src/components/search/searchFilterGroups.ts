import type { ParseKeys } from "i18next";
import type { SearchFilterKey, SearchPageFilters } from "./searchFilter";
import { RANGE_FIELDS } from "./searchFilterRanges";

export const FILTER_GROUPS = ["people", "camera", "lens", "taken", "place", "kind"] as const;
export type FilterGroup = (typeof FILTER_GROUPS)[number];

export const FILTER_GROUP_LABELS = {
  people: "searchfilter.section.people",
  camera: "searchfilter.section.camera",
  lens: "searchfilter.lens.label",
  taken: "searchfilter.group.taken",
  place: "searchfilter.section.location",
  kind: "searchfilter.group.kind",
} as const satisfies Record<FilterGroup, ParseKeys>;

const GROUP_CLEARED: Readonly<Record<FilterGroup, SearchPageFilters>> = {
  people: { person: undefined },
  camera: { camera: undefined },
  lens: { lens: undefined },
  taken: { taken_after: undefined, taken_before: undefined, no_timestamp: undefined },
  place: { place: undefined, has_location: undefined },
  kind: { media: undefined, no_album: undefined },
};

export function groupCleared(group: FilterGroup, favoriteRating: number | undefined): SearchPageFilters {
  const favorites = group === "kind" && favoriteRating !== undefined;
  return favorites ? { ...GROUP_CLEARED.kind, rating_min: undefined } : GROUP_CLEARED[group];
}

const isSet = (filters: SearchPageFilters, cleared: SearchPageFilters): boolean =>
  Object.keys(cleared).some(key => Reflect.get(filters, key) !== undefined);

export const groupActive = (
  group: FilterGroup,
  filters: SearchPageFilters,
  favoriteRating: number | undefined
): boolean => isSet(filters, groupCleared(group, favoriteRating));

const moreFilters = (favoriteRating: number | undefined): SearchPageFilters[] => [
  ...RANGE_FIELDS.map((field): SearchPageFilters => {
    const cleared: SearchPageFilters = {};
    cleared[field.min] = undefined;
    cleared[field.max] = undefined;
    return cleared;
  }),
  ...(favoriteRating === undefined ? [{ rating_min: undefined }] : []),
  { make: undefined },
  { file_type: undefined },
  { extension: undefined },
];

export const moreCleared = (favoriteRating: number | undefined): SearchPageFilters =>
  moreFilters(favoriteRating).reduce((all, one) => ({ ...all, ...one }), {});

export const countMoreFilters = (filters: SearchPageFilters, favoriteRating: number | undefined): number =>
  moreFilters(favoriteRating).filter(cleared => isSet(filters, cleared)).length;

export const SCOPE_KEYS = [
  "similar_to",
  "album",
  "event",
  "thing",
  "tag",
  "user_place",
  "folder",
] as const satisfies readonly SearchFilterKey[];
export type ScopeKey = (typeof SCOPE_KEYS)[number];

export const activeScopes = (filters: SearchPageFilters): ScopeKey[] =>
  SCOPE_KEYS.filter(key => filters[key] !== undefined);

export const countActiveFilters = (filters: SearchPageFilters, favoriteRating: number | undefined): number =>
  FILTER_GROUPS.filter(group => groupActive(group, filters, favoriteRating)).length +
  activeScopes(filters).length +
  countMoreFilters(filters, favoriteRating);
