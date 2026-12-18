import { describe, expect, it } from "vitest";
import { isTap, swipeStep, touchIntent } from "./touchPan";

describe("one finger on the phone canvas", () => {
  it("pans when zoomed, swipes when fitted, leaves items to the item", () => {
    expect(touchIntent(false, true)).toBe("pan");
    expect(touchIntent(false, false)).toBe("swipe");
    expect(touchIntent(true, true)).toBe("item");
    expect(touchIntent(true, false)).toBe("item");
  });

  it("turns a quick sideways stroke into the next or previous page", () => {
    expect(swipeStep(-120, 10, 200)).toBe(1);
    expect(swipeStep(120, -20, 200)).toBe(-1);
    expect(swipeStep(-30, 0, 200)).toBe(0);
    expect(swipeStep(-100, 90, 200)).toBe(0);
    expect(swipeStep(-200, 0, 2000)).toBe(0);
  });

  it("counts a short touch as a tap", () => {
    expect(isTap(3, 4)).toBe(true);
    expect(isTap(12, 0)).toBe(false);
  });
});
