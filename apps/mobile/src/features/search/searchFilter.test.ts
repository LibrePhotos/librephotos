import {
  activePreset,
  availableSorts,
  countFilters,
  effectiveSort,
  filterChips,
  hasFilters,
  MAX_PEOPLE,
  offlineFilterGaps,
  offlineSearchOptions,
  offlineSort,
  presetRange,
  togglePerson,
  withMediaChoice,
  withRating,
  withTaken,
  withValue,
  withoutSimilar,
} from "./searchFilter";

describe("search filters", () => {
  it("toggles people and caps them at the server's limit", () => {
    const one = togglePerson({}, 3);
    expect(one.person).toEqual([3]);
    expect(togglePerson(one, 3)).toEqual({});
    const full = { person: Array.from({ length: MAX_PEOPLE }, (_, i) => i + 1) };
    expect(togglePerson(full, 99)).toBe(full);
  });

  it("toggles a value off when it is picked again", () => {
    const set = withValue({}, "camera", "X-T5");
    expect(set).toEqual({ camera: "X-T5" });
    expect(withValue(set, "camera", "X-T5")).toEqual({});
    expect(withRating(withRating({}, 3), 3)).toEqual({});
  });

  it("maps the type choice onto file_type", () => {
    expect(withMediaChoice({}, "video")).toEqual({ file_type: "video" });
    expect(withMediaChoice({ file_type: "raw" }, "all")).toEqual({});
  });

  it("builds year presets and recognises them", () => {
    const today = new Date(2026, 11, 7);
    expect(presetRange("thisYear", today)).toEqual({ after: "2026-01-01", before: "2026-12-31" });
    expect(presetRange("lastYear", today)).toEqual({ after: "2025-01-01", before: "2025-12-31" });
    expect(presetRange("last12Months", today)).toEqual({ after: "2025-12-07", before: undefined });
    expect(activePreset(withTaken({}, "2025-01-01", "2025-12-31"), today)).toBe("lastYear");
    expect(activePreset(withTaken({}, "2025-01-02", undefined), today)).toBeUndefined();
  });

  it("lists one chip per filter, each person apart, and removes only its own", () => {
    const filters = { person: [1, 2], camera: "X-T5", taken_after: "2024-01-01", taken_before: "2024-12-31" };
    const chips = filterChips(filters);
    expect(chips.map((chip) => chip.key)).toEqual(["person-1", "person-2", "camera", "taken"]);
    expect(countFilters(filters)).toBe(4);
    const taken = chips.find((chip) => chip.key === "taken");
    expect(taken?.remove(filters)).toEqual({ person: [1, 2], camera: "X-T5" });
  });

  it("counts a similar-photo search as filtered but not in the badge", () => {
    expect(hasFilters({ similar_to: "abc" })).toBe(true);
    expect(countFilters({ similar_to: "abc" })).toBe(0);
    expect(hasFilters({})).toBe(false);
  });

  it("offers best match only for a ranked search", () => {
    expect(availableSorts(false)).not.toContain("relevance");
    expect(availableSorts(true)[0]).toBe("relevance");
    expect(effectiveSort(undefined, true)).toBe("relevance");
    expect(effectiveSort(undefined, false)).toBe("newest");
    expect(effectiveSort("relevance", false)).toBe("newest");
    expect(effectiveSort("largest", false)).toBe("largest");
  });

  it("turns the type, date span and order into offline search options", () => {
    const filters = withTaken({ file_type: "video", person: [1] }, "2024-01-01", "2024-12-31");
    expect(offlineSearchOptions(filters, "oldest")).toEqual({
      order: "oldest",
      media: "video",
      takenAfter: "2024-01-01",
      takenBefore: "2024-12-31",
    });
    expect(offlineSearchOptions({ file_type: "raw" }, "largest")).toEqual({ order: "newest" });
    expect(offlineSort("relevance")).toBe("newest");
  });

  it("drops a similar-photo search and keeps the other filters", () => {
    expect(withoutSimilar({ similar_to: "abc", camera: "X-T5" })).toEqual({ camera: "X-T5" });
    const plain = { camera: "X-T5" };
    expect(withoutSimilar(plain)).toBe(plain);
  });

  it("says which filters the offline matches cannot apply", () => {
    expect(offlineFilterGaps(withTaken({ file_type: "video" }, "2024-01-01", undefined))).toBe(false);
    expect(offlineFilterGaps({ person: [1] })).toBe(true);
    expect(offlineFilterGaps({ file_type: "raw" })).toBe(true);
  });
});
