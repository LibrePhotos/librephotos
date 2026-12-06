import { describe, expect, it } from "vitest";
import { defined } from "../../util/defined.test-utils";
import { atFaceTime, contentBox, sameRect } from "./videoFrame";

describe("where a video's picture sits in its element", () => {
  it("letterboxes a landscape video in a tall element", () => {
    expect(contentBox({ left: 0, top: 0, width: 400, height: 600 }, { width: 1920, height: 1080 })).toEqual({
      left: 0,
      top: 187.5,
      width: 400,
      height: 225,
    });
  });

  it("pillarboxes a portrait video in a wide element, from the element's own offset", () => {
    const box = defined(contentBox({ left: 10, top: 20, width: 1000, height: 500 }, { width: 1080, height: 1920 }));
    expect(box.left).toBeCloseTo(10 + (1000 - 281.25) / 2);
    expect(box.top).toBeCloseTo(20);
    expect(box.width).toBeCloseTo(281.25);
    expect(box.height).toBeCloseTo(500);
  });

  it("has no box before the size of either is known", () => {
    expect(contentBox({ left: 0, top: 0, width: 0, height: 0 }, { width: 1920, height: 1080 })).toBeNull();
    expect(contentBox({ left: 0, top: 0, width: 400, height: 300 }, { width: 0, height: 0 })).toBeNull();
  });

  it("compares boxes by value", () => {
    const box = { left: 1, top: 2, width: 3, height: 4 };
    expect(sameRect(box, { ...box })).toBe(true);
    expect(sameRect(box, { ...box, top: 5 })).toBe(false);
    expect(sameRect(null, null)).toBe(true);
    expect(sameRect(box, null)).toBe(false);
  });
});

describe("when the face's box shows on a video", () => {
  it("shows within a second of the face's time, paused there or playing past it", () => {
    expect(atFaceTime(42, 42)).toBe(true);
    expect(atFaceTime(41, 42)).toBe(true);
    expect(atFaceTime(42.9, 42)).toBe(true);
    expect(atFaceTime(43.5, 42)).toBe(false);
    expect(atFaceTime(10, 42)).toBe(false);
  });

  it("takes a face on the first frame as one at 0:00", () => {
    expect(atFaceTime(0.5, null)).toBe(true);
    expect(atFaceTime(3, null)).toBe(false);
  });
});
