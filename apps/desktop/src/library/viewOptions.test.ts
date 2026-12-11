import { describe, expect, it } from "vitest";
import {
  NO_LIBRARY_FILTER,
  clampPhotoSize,
  countActiveFilters,
  describeFilter,
  filterJson,
  formatVideoTime,
  parseFilter,
  parseOrder,
  parsePhotoSize,
  sameFilter,
} from "./viewOptions";

describe("view options", () => {
  it("reads a saved photo size, keeping it on the slider's steps and range", () => {
    expect(parsePhotoSize(null)).toBe(1);
    expect(parsePhotoSize("0.73")).toBe(0.75);
    expect(parsePhotoSize("9")).toBe(3);
    expect(parsePhotoSize("nope")).toBe(1);
    expect(clampPhotoSize(0.1)).toBe(0.25);
  });

  it("reads a saved order, newest first otherwise", () => {
    expect(parseOrder("largest")).toBe("largest");
    expect(parseOrder("sideways")).toBe("newest");
    expect(parseOrder(null)).toBe("newest");
  });

  it("round-trips a saved filter and ignores what it does not know", () => {
    const filter = { media: "videos" as const, favorites: true, raw: false };
    expect(parseFilter(filterJson(filter))).toEqual(filter);
    expect(parseFilter('{"media":"gifs","favorites":"yes"}')).toEqual(NO_LIBRARY_FILTER);
    expect(parseFilter("[1]")).toEqual(NO_LIBRARY_FILTER);
    expect(parseFilter("{")).toEqual(NO_LIBRARY_FILTER);
  });

  it("counts and describes what narrows the timeline", () => {
    expect(countActiveFilters(NO_LIBRARY_FILTER)).toBe(0);
    expect(describeFilter(NO_LIBRARY_FILTER)).toBe("everything");
    const f = { media: "photos" as const, favorites: true, raw: true };
    expect(countActiveFilters(f)).toBe(3);
    expect(describeFilter(f)).toBe("photos, favourites only, RAW only");
    expect(sameFilter(f, { ...f })).toBe(true);
    expect(sameFilter(f, NO_LIBRARY_FILTER)).toBe(false);
  });

  it("writes a video's length like the web", () => {
    expect(formatVideoTime(7_900)).toBe("0:07");
    expect(formatVideoTime(75_000)).toBe("1:15");
    expect(formatVideoTime(3_725_000)).toBe("1:02:05");
  });
});
