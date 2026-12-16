import { describe, expect, it } from "vitest";
import { isRoundItem, nextOpen, reviewOf, roundItems, tally } from "./round";

const items = roundItems({
  calibrated: true,
  results: [
    { image_hash: "a", video: false, score: 0.9 },
    { image_hash: "b", video: true, score: 0.6 },
    { image_hash: "c", video: false, score: 0.3 },
  ],
});

describe("smart tag review round", () => {
  it("shows each suggestion once, in the order it was ranked", () => {
    expect(items.map(item => item.id)).toEqual(["a", "b", "c"]);
    const [first, second] = items;
    expect(second?.type).toBe("video");
    expect(first?.type).toBeUndefined();
    expect(first !== undefined && isRoundItem(first)).toBe(true);
  });

  it("moves on to the next photo not answered yet", () => {
    expect(nextOpen(items, "a", { a: "yes" })?.id).toBe("b");
    expect(nextOpen(items, "a", { a: "yes", b: "no" })?.id).toBe("c");
  });

  it("goes back to a photo that was skipped once the end is reached", () => {
    expect(nextOpen(items, "c", { c: "no" })?.id).toBe("a");
  });

  it("ends the round when every photo is answered", () => {
    expect(nextOpen(items, "c", { a: "yes", b: "no", c: "no" })).toBeUndefined();
    expect(nextOpen(items, "missing", {})).toBeUndefined();
  });

  it("sends one answer at a time", () => {
    expect(reviewOf("a", "yes")).toEqual({ confirmed: ["a"], rejected: [] });
    expect(reviewOf("b", "no")).toEqual({ confirmed: [], rejected: ["b"] });
  });

  it("counts the answers of the round", () => {
    expect(tally({ a: "yes", b: "no", c: "no" })).toEqual({ yes: 1, no: 2 });
  });
});
