import { describe, expect, it } from "vitest";
import { isPinching, pinchTracker } from "./pinch";
import { insideRect, isTap, swipeStep, touchPlan } from "./touchPan";

const start = { pinching: false, control: false, item: "none", zoomed: false } as const;

describe("one finger on the phone canvas", () => {
  it("moves an item only when it is already selected", () => {
    expect(touchPlan({ ...start, item: "selected" })).toEqual({ drag: "item", tap: "none" });
    expect(touchPlan({ ...start, item: "selected", zoomed: true })).toEqual({ drag: "item", tap: "none" });
  });

  it("swipes at fit and pans when zoomed, also when it starts on an unselected item", () => {
    expect(touchPlan({ ...start, item: "unselected" })).toEqual({ drag: "swipe", tap: "select" });
    expect(touchPlan({ ...start, item: "unselected", zoomed: true })).toEqual({ drag: "pan", tap: "select" });
    expect(touchPlan(start)).toEqual({ drag: "swipe", tap: "clear" });
    expect(touchPlan({ ...start, zoomed: true })).toEqual({ drag: "pan", tap: "clear" });
  });

  it("leaves controls to themselves and does nothing for a second finger", () => {
    expect(touchPlan({ ...start, control: true, item: "selected" })).toEqual({ drag: "none", tap: "none" });
    expect(touchPlan({ ...start, pinching: true, item: "selected" })).toEqual({ drag: "none", tap: "none" });
    expect(touchPlan({ ...start, pinching: true, zoomed: true })).toEqual({ drag: "none", tap: "none" });
  });

  it("counts a touch outside the item's own box as outside", () => {
    const rect = { left: 10, top: 10, right: 50, bottom: 40 };
    expect(insideRect(rect, 10, 40)).toBe(true);
    expect(insideRect(rect, 3, 20)).toBe(false);
    expect(insideRect(rect, 30, 47)).toBe(false);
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

const touchAt = (pointerId: number, clientX: number, clientY: number) => ({
  pointerType: "touch",
  pointerId,
  clientX,
  clientY,
});

describe("pinch", () => {
  it("zooms by the distance between the first two fingers", () => {
    const scales: number[] = [];
    const tracker = pinchTracker({ start: () => undefined, move: scale => scales.push(scale) });
    tracker.down(touchAt(1, 0, 0));
    tracker.down(touchAt(2, 100, 0));
    tracker.move(touchAt(2, 200, 0));
    expect(scales).toEqual([2]);
  });

  it("starts again from the fingers left when one of three lifts", () => {
    const scales: number[] = [];
    let starts = 0;
    const tracker = pinchTracker({ start: () => (starts += 1), move: scale => scales.push(scale) });
    tracker.down(touchAt(1, 0, 0));
    tracker.down(touchAt(2, 100, 0));
    tracker.down(touchAt(3, 0, 300));
    tracker.up(touchAt(1, 0, 0));
    expect(starts).toBe(2);
    tracker.move(touchAt(3, 0, 600));
    expect(scales.at(-1)).toBeCloseTo(Math.hypot(100, 600) / Math.hypot(100, 300));
    tracker.up(touchAt(2, 0, 0));
    tracker.up(touchAt(3, 0, 0));
  });

  it("tells whether two fingers are down", () => {
    const tracker = pinchTracker({ start: () => undefined, move: () => undefined });
    tracker.down(touchAt(1, 0, 0));
    expect(isPinching()).toBe(false);
    tracker.down(touchAt(2, 10, 0));
    expect(isPinching()).toBe(true);
    tracker.up(touchAt(2, 10, 0));
    expect(isPinching()).toBe(false);
    tracker.up(touchAt(1, 0, 0));
  });
});
