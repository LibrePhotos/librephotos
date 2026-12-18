import { describe, expect, it } from "vitest";
import { squareBoxes } from "./geometry";
import { edgeSpeed, placeAt, shownIndexes, SQUARE_GAP, squareScrollLeft, squaresWidth } from "./reorder";

const SIZE = 56;
const ORIGIN = 195;
const squares = squareBoxes(8, SIZE, SQUARE_GAP, ORIGIN);
const square = (index: number) => {
  const box = squares[index];
  if (box === undefined) throw new Error(`no square ${index}`);
  return box;
};
const grip = (from: number) => ({ boxes: squares, from, grab: SIZE / 2, width: SIZE });

describe("phone reorder", () => {
  it("drops the clip at the square under the finger on a scrolled timeline", () => {
    const scrollLeft = 230;
    const finger = 300;
    const place = placeAt(grip(2), finger + scrollLeft);
    expect(place.index).toBe(5);
    expect(place.ghostLeft + SIZE / 2).toBe(finger + scrollLeft);
  });

  it("drops before the first clip when the finger is left of it", () => {
    expect(placeAt(grip(4), ORIGIN + 5).index).toBe(0);
    expect(placeAt(grip(4), ORIGIN + 8 * (SIZE + SQUARE_GAP) + 20).index).toBe(7);
  });

  it("scrolls so the pressed clip's square is under the finger", () => {
    const box = square(6);
    const left = squareScrollLeft(box, 120);
    expect(box.left + box.width / 2 - left).toBe(120);
    expect(squareScrollLeft(square(0), 380)).toBe(0);
  });

  it("makes room to scroll to the last square", () => {
    expect(squaresWidth(8, SIZE, ORIGIN, 195)).toBe(ORIGIN + 8 * (SIZE + SQUARE_GAP) + 195);
  });

  it("scrolls at the edges, faster closer to them, and not in the middle", () => {
    expect(edgeSpeed(200, 0, 390)).toBe(0);
    expect(edgeSpeed(2, 0, 390)).toBeLessThan(edgeSpeed(40, 0, 390));
    expect(edgeSpeed(40, 0, 390)).toBeLessThan(0);
    expect(edgeSpeed(388, 0, 390)).toBeGreaterThan(edgeSpeed(350, 0, 390));
    expect(edgeSpeed(350, 0, 390)).toBeGreaterThan(0);
  });

  it("keeps the dragged clip in the page when it is outside the visible window", () => {
    expect(shownIndexes(4, 7, 12)).toEqual([4, 5, 6, 12]);
    expect(shownIndexes(4, 7, 1)).toEqual([1, 4, 5, 6]);
    expect(shownIndexes(4, 7, 5)).toEqual([4, 5, 6]);
    expect(shownIndexes(4, 7, -1)).toEqual([4, 5, 6]);
  });
});
