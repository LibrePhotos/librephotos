import { beforeEach, describe, expect, it } from "vitest";
import { clearRecentSearches, readRecentSearches, recordRecentSearch } from "./recentSearches";
import { STORAGE_KEYS } from "./storage";

beforeEach(() => localStorage.clear());

describe("recent searches", () => {
  it("keeps the last five, newest first, each once whatever its case", () => {
    ["a", "b", "c", "d", "e", "f", "C"].forEach(term => recordRecentSearch("1", term));
    expect(readRecentSearches("1")).toEqual(["C", "f", "e", "d", "b"]);
  });

  it("keeps each user's searches apart, also when one clears them", () => {
    recordRecentSearch("1", "berlin");
    recordRecentSearch("2", "lisbon");
    clearRecentSearches("1");
    expect(readRecentSearches("1")).toEqual([]);
    expect(readRecentSearches("2")).toEqual(["lisbon"]);
  });

  it.each(["not json", "[1,2]", '{"1":"berlin"}', '{"1":[1,2]}'])("starts over from a broken store: %s", stored => {
    localStorage.setItem(STORAGE_KEYS.recentSearches, stored);
    expect(readRecentSearches("1")).toEqual([]);
    recordRecentSearch("1", "berlin");
    expect(readRecentSearches("1")).toEqual(["berlin"]);
  });
});
