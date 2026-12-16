import { GRID_GAP, justifyRows, minRowAspect, rowWidth, targetRowHeight, tileAspect } from "./justify";

const PHONE = 390;
const shapes = (...ratios: (number | null)[]) => ratios.map((aspectRatio, id) => ({ id, aspectRatio }));
const ids = (rows: ReturnType<typeof justifyRows<{ id: number; aspectRatio: number | null }>>) =>
  rows.map((row) => row.tiles.map((tile) => tile.item.id));

describe("justifyRows", () => {
  it("fills every row but the last from edge to edge, in order", () => {
    const rows = justifyRows(shapes(1.5, 0.67, 0.75, 1.5, 1.78, 1.33, 1, 0.56, 2.1, 1.5), PHONE);
    expect(ids(rows).flat()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const row of rows.slice(0, -1)) expect(rowWidth(row)).toBe(PHONE);
    for (const row of rows) for (const tile of row.tiles) expect(Number.isInteger(tile.width)).toBe(true);
  });

  it("gives each photo its own shape instead of a square", () => {
    const [row] = justifyRows(shapes(1.5, 0.75, 0.75), PHONE);
    for (const tile of row.tiles) expect(tile.width / row.height).toBeCloseTo(tile.item.aspectRatio ?? 0, 1);
  });

  it("keeps a short last row at the usual height instead of stretching it", () => {
    const [row] = justifyRows(shapes(1.5), PHONE);
    expect(row.height).toBe(targetRowHeight(PHONE));
    expect(rowWidth(row)).toBeLessThan(PHONE);
  });

  it("never lets a short last row run past the edge", () => {
    const [row] = justifyRows(shapes(0.46, 0.46, 0.46, 0.46, 0.46, 0.46), PHONE);
    expect(row.tiles).toHaveLength(6);
    expect(rowWidth(row)).toBeLessThanOrEqual(PHONE);
  });

  it("puts more photos on a row at a larger scale and on a wider screen", () => {
    const many = shapes(...Array.from({ length: 12 }, () => 1.5));
    const first = (width: number, scale?: number) => justifyRows(many, width, scale)[0].tiles.length;
    expect(first(PHONE, 0.5)).toBe(1);
    expect(first(PHONE)).toBe(2);
    expect(first(PHONE, 1.8)).toBe(4);
    expect(first(1024)).toBe(4);
  });

  it("lays out nothing without a width or without photos", () => {
    expect(justifyRows(shapes(1), 0)).toEqual([]);
    expect(justifyRows([], PHONE)).toEqual([]);
  });
});

describe("tileAspect", () => {
  it("treats a photo of unknown shape as a square and limits extreme ones", () => {
    expect(tileAspect(null)).toBe(1);
    expect(tileAspect(0)).toBe(1);
    expect(tileAspect(NaN)).toBe(1);
    expect(tileAspect(12)).toBe(4);
    expect(tileAspect(0.1)).toBe(0.4);
  });

  it("matches the web grid's row target on a phone", () => {
    expect(minRowAspect(PHONE)).toBe(2.8);
    expect(GRID_GAP).toBe(2);
  });
});
