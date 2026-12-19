import { describe, expect, it } from "vitest";
import { openingPps } from "./useTimelineViewState";

describe("openingPps", () => {
  it("fits a long movie into the desktop timeline", () => {
    const pps = openingPps(257, "desktop", 1440);
    expect(257 * pps).toBeCloseTo(1360, 0);
  });

  it("fits a short movie too", () => {
    expect(10 * openingPps(10, "desktop", 1440)).toBeCloseTo(1360, 0);
  });

  it("keeps the phone scale", () => {
    expect(openingPps(257, "phone", 390)).toBe(52);
  });

  it("uses a default scale for an empty movie", () => {
    expect(openingPps(0, "desktop", 1440)).toBe(40);
  });
});
