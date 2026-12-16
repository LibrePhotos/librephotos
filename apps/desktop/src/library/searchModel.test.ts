import { ApiError } from "@librephotos/api-client/core";
import { describe, expect, it } from "vitest";
import type { LibraryFile } from "./api";
import {
  addPerson,
  countSearchFilters,
  filterRejection,
  localOnly,
  fuzzyMatch,
  hasSearchFilters,
  localFilterOf,
  mergeResults,
  needsServer,
  searchChips,
  serverFiltersOf,
  sortHits,
  takenPreset,
  type SearchFilters,
} from "./searchModel";
import type { ServerHit } from "./serverHit";

const anna = { id: 3, name: "Anna", face: "face-3" };
const ben = { id: 7, name: "Ben", face: null };

function file(path: string, takenMs: number): LibraryFile {
  return {
    id: path,
    path,
    name: path,
    size: 1,
    modifiedMs: takenMs,
    kind: "image",
    width: 1,
    height: 1,
    takenMs,
    dated: true,
    inLibrary: true,
    remote: "unknown",
    md5: null,
    rating: 0,
    favorite: false,
    durationMs: null,
  addedMs: null,
  hidden: false,
  archived: false,
  trashedMs: null,
  };
}

function hit(imageHash: string, date: string | null): ServerHit {
  return { imageHash, date, video: false, videoMs: null, rating: 0, favorite: false, thumbhash: null };
}

describe("search filters", () => {
  const all: SearchFilters = { rating: "favorites", takenAfter: "2024-01-01", takenBefore: "2024-12-31", camera: "X-T5", fileType: "raw", people: [anna, ben] };

  it("counts one per chip, a day span once and each person once", () => {
    expect(countSearchFilters({})).toBe(0);
    expect(hasSearchFilters({})).toBe(false);
    expect(countSearchFilters(all)).toBe(6);
    expect(countSearchFilters({ takenBefore: "2024-01-01" })).toBe(1);
    expect(countSearchFilters({ folder: "Pictures/Trip/Day 1" })).toBe(1);
  });

  it("keeps a folder to this computer and names it on its chip", () => {
    const inFolder: SearchFilters = { folder: "Pictures/Trip/Day 1", rating: 3 };
    expect(localOnly(inFolder)).toBe(true);
    expect(localOnly({ rating: 3 })).toBe(false);
    expect(localFilterOf(inFolder)).toMatchObject({ folder: "Pictures/Trip/Day 1", rating: 3 });
    expect(serverFiltersOf(inFolder, 4)).not.toHaveProperty("folder");
    const chip = searchChips(inFolder).find(c => c.id === "folder");
    expect(chip?.label).toBe("Folder: Day 1");
    expect(chip?.remove(inFolder)).toEqual({ folder: undefined, rating: 3 });
  });

  it("keeps a map area to this computer, combined with the other filters", () => {
    const area = { south: 47, west: 10, north: 49, east: 13 };
    const inArea: SearchFilters = { area, rating: 3 };
    expect(localOnly(inArea)).toBe(true);
    expect(countSearchFilters(inArea)).toBe(2);
    expect(localFilterOf(inArea)).toMatchObject({ area, rating: 3 });
    expect(serverFiltersOf(inArea, 4)).not.toHaveProperty("area");
    const chip = searchChips(inArea).find(c => c.id === "area");
    expect(chip?.label).toBe("In this area");
    expect(chip?.remove(inArea)).toEqual({ area: undefined, rating: 3 });
  });

  it("reads a refused filter from the server's 400", () => {
    const refused = new ApiError(400, "/api/photos/searchlist/", "Bad Request", {}, "Must not be below taken_after.");
    expect(filterRejection(refused)).toBe("Must not be below taken_after");
    expect(filterRejection(new ApiError(503, "/api/photos/searchlist/", "Unavailable", {}, "starting"))).toBeNull();
    expect(filterRejection(new ApiError(400, "/x", "Bad Request"))).toBeNull();
    expect(filterRejection(new Error("offline"))).toBeNull();
  });

  it("reads as the web's chips, in the panel's order", () => {
    expect(searchChips(all, "en-US").map(c => c.label)).toEqual([
      "With Anna",
      "With Ben",
      "Camera: X-T5",
      "Favorites only",
      "Taken Jan 1, 2024 to Dec 31, 2024",
      "Has a RAW file",
    ]);
    expect(searchChips({ rating: 1 }).map(c => c.label)).toEqual(["1 star or more"]);
    expect(searchChips({ rating: 4 }).map(c => c.label)).toEqual(["4 stars or more"]);
    expect(searchChips({ fileType: "video" }).map(c => c.label)).toEqual(["Main file is a video"]);
    expect(searchChips({ takenAfter: "2024-03-05" }, "en-US").map(c => c.label)).toEqual(["Taken on or after Mar 5, 2024"]);
  });

  it("removes only its own filter", () => {
    const chips = searchChips(all);
    const annaChip = chips.find(c => c.id === "person-3");
    const taken = chips.find(c => c.id === "taken");
    expect(annaChip?.remove(all).people).toEqual([ben]);
    expect(taken?.remove(all)).toMatchObject({ takenAfter: undefined, takenBefore: undefined, camera: "X-T5" });
    const onlyBen = chips.find(c => c.id === "person-7")?.remove({ people: [ben] });
    expect(onlyBen?.people).toBeUndefined();
  });

  it("adds a person once", () => {
    expect(addPerson(addPerson({}, anna), anna).people).toEqual([anna]);
  });

  it("sends the server's parameters and keeps people to the server", () => {
    expect(serverFiltersOf(all, 4)).toEqual({
      rating_min: 4,
      taken_after: "2024-01-01",
      taken_before: "2024-12-31",
      camera: "X-T5",
      file_type: "raw",
      person: [3, 7],
    });
    expect(serverFiltersOf({ rating: 2 }, 4).rating_min).toBe(2);
    expect(serverFiltersOf({}, 4).person).toBeUndefined();
    expect(localFilterOf(all)).toEqual({ rating: "favorites", takenAfter: "2024-01-01", takenBefore: "2024-12-31", camera: "X-T5", fileType: "raw" });
    expect(needsServer(all)).toBe(true);
    expect(needsServer({ camera: "x" })).toBe(false);
  });

  it("computes the day presets", () => {
    const now = new Date(2026, 11, 11);
    expect(takenPreset("thisyear", now)).toEqual({ takenAfter: "2026-01-01", takenBefore: "2026-12-31" });
    expect(takenPreset("lastyear", now)).toEqual({ takenAfter: "2025-01-01", takenBefore: "2025-12-31" });
    expect(takenPreset("last12months", now)).toEqual({ takenAfter: "2025-12-11", takenBefore: undefined });
  });
});

describe("search results", () => {
  it("matches letters in order, ignoring case, accents and spaces", () => {
    expect(fuzzyMatch("cafe", "Café Central")).toBe(true);
    expect(fuzzyMatch("brln", "Berlin")).toBe(true);
    expect(fuzzyMatch("nilreb", "Berlin")).toBe(false);
    expect(fuzzyMatch("  ", "anything")).toBe(true);
  });

  it("keeps relevance order and puts server-found files after, once", () => {
    const a = file("a", 1);
    const b = file("b", 3);
    const c = file("c", 2);
    expect(mergeResults([a, b], [b, c], "relevance", () => true).map(f => f.path)).toEqual(["a", "b", "c"]);
    expect(mergeResults([a, b], [c], "newest", () => true).map(f => f.path)).toEqual(["b", "c", "a"]);
    expect(mergeResults([a, b], [c], "oldest", () => true).map(f => f.path)).toEqual(["a", "c", "b"]);
    expect(mergeResults([a, b], [c], "newest", f => f.path !== "b").map(f => f.path)).toEqual(["c", "a"]);
  });

  it("sorts server hits by date with undated ones last", () => {
    const hits = [hit("x", "2024-01-02T00:00:00Z"), hit("u", null), hit("y", "2025-01-01T00:00:00Z")];
    expect(sortHits(hits, "newest").map(h => h.imageHash)).toEqual(["y", "x", "u"]);
    expect(sortHits(hits, "oldest").map(h => h.imageHash)).toEqual(["x", "y", "u"]);
    expect(sortHits(hits, "relevance").map(h => h.imageHash)).toEqual(["x", "u", "y"]);
  });
});
