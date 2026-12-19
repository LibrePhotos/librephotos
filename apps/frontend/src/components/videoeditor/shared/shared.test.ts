import { describe, expect, it, vi } from "vitest";
import { drawCover, drawTiles, type TileCanvas } from "./drawTiles";
import { filmstripLayout, stepFor } from "./filmstripLayout";
import { peakBuckets, resamplePeaks } from "./peaksLayout";

type FakeFrame = Readonly<{ width: number; height: number; name: string }>;

function fakeCanvas() {
  const drawImage = vi.fn<TileCanvas<FakeFrame>["drawImage"]>();
  return { canvas: { drawImage }, drawImage };
}

describe("filmstrip layout", () => {
  it("rounds the time a tile covers up to a power of two, so zooming reuses frames", () => {
    expect(stepFor(0.7)).toBe(1);
    expect(stepFor(1.2)).toBe(2);
    expect(stepFor(0.2)).toBe(0.25);
    expect(stepFor(0)).toBe(1);
  });

  it("covers the clip's width with tiles that each show the frame in their middle", () => {
    const layout = filmstripLayout({ from: 10, to: 18, width: 400, height: 50, aspect: 1 });
    expect(layout.step).toBe(1);
    expect(layout.tiles).toHaveLength(8);
    expect(layout.tiles[0]).toEqual({ x: 0, width: 50, time: 10.5 });
    expect(layout.tiles.at(-1)?.time).toBe(17.5);
  });

  it("lays out only the visible part of a long clip", () => {
    const layout = filmstripLayout({
      from: 0,
      to: 100,
      width: 10000,
      height: 50,
      aspect: 1,
      visibleLeft: 2000,
      visibleRight: 2300,
    });
    expect(layout.tiles[0]?.x).toBe(2000);
    expect(layout.tiles.every(tile => tile.x < 2300)).toBe(true);
  });

  it("has no tiles for an empty span", () => {
    expect(filmstripLayout({ from: 2, to: 2, width: 100, height: 40, aspect: 1 }).tiles).toEqual([]);
  });
});

describe("drawing tiles", () => {
  it("crops a frame to fill its tile", () => {
    const { canvas, drawImage } = fakeCanvas();
    drawCover(canvas, { width: 200, height: 100, name: "a" }, 10, 50, 50);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 50, 0, 100, 100, 10, 0, 50, 50);
  });

  it("holds the last frame over tiles whose frame has not come yet", () => {
    const { canvas, drawImage } = fakeCanvas();
    const first: FakeFrame = { width: 10, height: 10, name: "first" };
    const tiles = [
      { x: 0, width: 10, time: 0.5 },
      { x: 10, width: 10, time: 1.5 },
    ];
    const drawn = drawTiles(canvas, tiles, new Map([[0.5, first]]), 0, 10);
    expect(drawn).toBe(1);
    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(drawImage.mock.calls[1]?.[0]).toBe(first);
  });
});

describe("peaks", () => {
  it("reads a fixed number of buckets per second of source", () => {
    expect(peakBuckets(10)).toBe(240);
    expect(peakBuckets(0)).toBe(0);
    expect(peakBuckets(10000)).toBe(4000);
  });

  it("takes the loudest bucket of each column of a part of the source", () => {
    const peaks = new Float32Array([0.1, 0.9, 0.2, 0.3, 0.5, 0.4, 0.8, 0.1]);
    expect(Array.from(resamplePeaks(peaks, 0, 1, 2))).toEqual([expect.closeTo(0.9), expect.closeTo(0.8)]);
    expect(Array.from(resamplePeaks(peaks, 0.5, 1, 2))).toEqual([expect.closeTo(0.5), expect.closeTo(0.8)]);
  });
});
