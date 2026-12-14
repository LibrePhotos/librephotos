import { describe, expect, it } from "vitest";
import { CLEARED_SEARCH_PAGE, type SearchPageFilters } from "./searchFilter";
import {
  activeScopes,
  countActiveFilters,
  countMoreFilters,
  FILTER_GROUPS,
  groupActive,
  groupCleared,
  moreCleared,
  SCOPE_KEYS,
} from "./searchFilterGroups";

const active = (filters: SearchPageFilters, favoriteRating?: number) =>
  FILTER_GROUPS.filter(group => groupActive(group, filters, favoriteRating));

describe("the filter bar's groups", () => {
  it("gives every filter a pill, a place in the drawer or a scope of its own", () => {
    const keys = [
      ...FILTER_GROUPS.flatMap(group => Object.keys(groupCleared(group, undefined))),
      ...Object.keys(moreCleared(undefined)),
      ...SCOPE_KEYS,
    ];
    expect(keys.sort()).toEqual(Object.keys(CLEARED_SEARCH_PAGE).sort());
  });

  it("lights the pill its filter belongs to", () => {
    expect(active({ person: [3], has_location: false, media: "videos" })).toEqual(["people", "place", "kind"]);
    expect(active({ no_timestamp: true })).toEqual(["taken"]);
    expect(active({ camera: undefined })).toEqual([]);
  });

  it("keeps the rating under More for stars and under Type for favorites", () => {
    expect(active({ rating_min: 4 })).toEqual([]);
    expect(countMoreFilters({ rating_min: 4 }, undefined)).toBe(1);
    expect(active({ rating_min: 4 }, 4)).toEqual(["kind"]);
    expect(countMoreFilters({ rating_min: 4 }, 4)).toBe(0);
    expect(groupCleared("kind", 4)).toHaveProperty("rating_min", undefined);
  });

  it("counts both ends of a range once", () => {
    const filters: SearchPageFilters = { iso_min: 100, iso_max: 800, make: "FUJIFILM", camera: "X-T5", album: 5 };
    expect(countMoreFilters(filters, undefined)).toBe(2);
    expect(activeScopes(filters)).toEqual(["album"]);
    expect(countActiveFilters(filters, undefined)).toBe(4);
  });
});
