import { describe, expect, it } from "vitest";
import {
  buildFaceGridRows,
  faceGridLayout,
  faceRowHeights,
  faceRowKinds,
  layoutWidthOf,
  tileHeight,
  tileWidth,
} from "./faceGridRows";
import type { GridRows } from "./hooks/useVirtualizedGrid";

const group = (id: number, faceCount: number) => ({
  id,
  name: `Group ${id}`,
  kind: "CLUSTER",
  face_count: faceCount,
  faces: Array.from({ length: faceCount }, (_unused, index) => ({
    id: index,
    image: null,
    face_url: null,
    photo: "",
    person: id,
    isTemp: true,
  })),
});

const NOTHING = new Set<number>();
const DESKTOP = faceGridLayout(layoutWidthOf(1200));
const PHONE = faceGridLayout(layoutWidthOf(366));
const shape = (rows: GridRows) => rows.map(row => row.map(cell => ("name" in cell ? cell.name : "face")).join(","));

describe("the faces grid's sizes", () => {
  it("fills the desktop width with one even grid of faces at least as large as the old pairs", () => {
    expect(DESKTOP).toMatchObject({ width: 1184, columns: 10, faceSize: 112, tileFaceSize: 112, tileMinCells: 1 });
    expect(DESKTOP.faceSize).toBeGreaterThanOrEqual(111);
  });

  it("keeps four faces across a phone, as large as before in an open group", () => {
    expect(PHONE).toMatchObject({ width: 366, columns: 4, faceSize: 86 });
  });

  it("fits two tiles of two faces side by side on a phone", () => {
    expect(PHONE.tileMinCells).toBe(2);
    expect(2 * tileWidth(PHONE, 2) + PHONE.groupGap).toBeLessThanOrEqual(PHONE.width);
    expect(tileWidth(PHONE, 1)).toBe(tileWidth(PHONE, 2));
  });

  it("never lays an open group out wider than the grid, nor its faces past 128px", () => {
    for (let width = 320; width <= 2600; width += 7) {
      const layout = faceGridLayout(width);
      const band = layout.columns * layout.faceSize + (layout.columns - 1) * 4 + 2 * (1 + layout.padding);
      expect(band).toBeLessThanOrEqual(width);
      expect(layout.faceSize).toBeLessThanOrEqual(128);
      expect(layout.tileFaceSize).toBeLessThanOrEqual(layout.faceSize);
    }
  });

  it("sizes a tile to its faces, so a small group leaves no empty place", () => {
    expect([1, 2, 3, 4, 9].map(count => tileWidth(DESKTOP, count))).toEqual([138, 254, 370, 486, 486]);
  });
});

describe("the faces grid's rows", () => {
  it("packs groups of up to four faces into rows of tiles as wide as the grid", () => {
    const groups = [group(1, 2), group(2, 1), group(3, 4), group(4, 2), group(5, 3)];
    const rows = buildFaceGridRows(groups, DESKTOP, NOTHING);

    expect(shape(rows)).toEqual([
      "Group 1,face,face,Group 2,face,Group 3,face,face,face,face,Group 4,face,face",
      "Group 5,face,face,face",
    ]);
    expect(faceRowKinds(rows)).toEqual(["tiles", "tiles"]);
  });

  it("opens a group of more than four faces into a header and rows of its faces", () => {
    const rows = buildFaceGridRows([group(1, 2), group(2, 23), group(3, 1)], DESKTOP, NOTHING);

    expect(rows.map(row => row.length)).toEqual([3, 1, 10, 10, 3, 2]);
    expect(faceRowKinds(rows)).toEqual(["tiles", "header", "faces", "faces", "lastFaces", "tiles"]);
  });

  it("folds a big group into a tile of its first four faces, between the other tiles", () => {
    const folded = new Set([2]);
    const rows = buildFaceGridRows([group(1, 2), group(2, 9), group(3, 2)], DESKTOP, folded);

    expect(shape(rows)).toEqual(["Group 1,face,face,Group 2,face,face,face,face,Group 3,face,face"]);
  });

  it("gives every row the height the CSS draws it at", () => {
    const rows = buildFaceGridRows([group(1, 1), group(2, 6), group(3, 4)], DESKTOP, NOTHING);

    expect(faceRowKinds(rows)).toEqual(["tiles", "header", "lastFaces", "tiles"]);
    expect(tileHeight(DESKTOP)).toBe(1 + 12 + 24 + 26 + 8 + 112 + 12 + 1);
    expect(faceRowHeights(rows, DESKTOP)).toEqual([196 + 16, 1 + 12 + 32 + 8, 112 + 12 + 1 + 16, 196 + 16]);
  });

  it("puts 4px between an open group's lines of faces", () => {
    const rows = buildFaceGridRows([group(1, 12)], PHONE, NOTHING);

    expect(faceRowKinds(rows)).toEqual(["header", "faces", "faces", "lastFaces"]);
    expect(faceRowHeights(rows, PHONE)).toEqual([1 + 8 + 32 + 8, 86 + 4, 86 + 4, 86 + 4 + 1 + 8]);
  });

  it("makes every tile in a row the same height, whatever its face count", () => {
    const one = buildFaceGridRows([group(1, 1)], DESKTOP, NOTHING);
    const four = buildFaceGridRows([group(1, 4)], DESKTOP, NOTHING);

    expect(faceRowHeights(one, DESKTOP)).toEqual(faceRowHeights(four, DESKTOP));
  });
});
