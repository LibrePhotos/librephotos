import { describe, expect, it } from "vitest";
import { followScroll, movieFits } from "./follow";

describe("timeline follows the playhead", () => {
  it("leaves the scroll alone while the playhead is in view", () => {
    expect(followScroll(500, 0, 1000, false)).toBeNull();
  });

  it("centres a playhead that jumped out of view", () => {
    expect(followScroll(5000, 0, 1000, false)).toBe(4500);
    expect(followScroll(100, 3000, 1000, false)).toBe(0);
  });

  it("pages ahead while playing", () => {
    expect(followScroll(1990, 1000, 1000, true)).toBe(1950);
  });

  it("knows when the whole movie fits, so Fit can show it from the start", () => {
    expect(movieFits(16, 60, 20, 1400)).toBe(true);
    expect(movieFits(16, 60, 40, 1400)).toBe(false);
  });
});
