import { describe, expect, it } from "vitest";
import { placeBlock } from "./placeText";

describe("placeBlock", () => {
  it("lays a level line over its box", () => {
    const box = [[0.1, 0.2], [0.5, 0.2], [0.5, 0.3], [0.1, 0.3]];
    expect(placeBlock({ text: "Hello", box }, 500)).toEqual({ text: "Hello", x: 100, y: 100, width: 400, height: 50, angle: 0 });
  });

  it("turns with a slanted line", () => {
    const box = [[0.1, 0.1], [0.1, 0.5], [0, 0.5], [0, 0.1]];
    const placed = placeBlock({ text: "Up", box }, 1000);
    expect(placed).toMatchObject({ x: 100, y: 100, angle: 90 });
    expect(placed?.width).toBeCloseTo(400);
    expect(placed?.height).toBeCloseTo(100);
  });

  it("leaves out a block without text, corners or size", () => {
    const point = [[0.1, 0.1], [0.1, 0.1], [0.1, 0.1], [0.1, 0.1]];
    expect(placeBlock({ text: "", box: [[0, 0], [1, 0], [1, 1], [0, 1]] }, 500)).toBeNull();
    expect(placeBlock({ text: "x", box: [[0, 0], [1, 0]] }, 500)).toBeNull();
    expect(placeBlock({ text: "x", box: [[], [1, 0], [1, 1], [0, 1]] }, 500)).toBeNull();
    expect(placeBlock({ text: "x", box: point }, 500)).toBeNull();
  });
});
