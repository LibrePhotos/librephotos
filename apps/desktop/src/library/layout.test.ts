import { describe, expect, it } from "vitest";
import { DAY_HEADER, blocksToRender, firstBlockAt, justify, minAspectRatio, type Block, type Part } from "./layout";

const group = (label: string | null, start: number, end: number): Part => ({
  kind: "group",
  label,
  day: label === null ? null : start,
  count: end - start,
  source: 0,
  start,
  end,
});

const square = () => 1;
const headers = (blocks: Block[]) => blocks.filter(b => b.kind === "header");
const rows = (blocks: Block[]) => blocks.filter(b => b.kind === "row");

describe("justify", () => {
  it("gives a long day's header the height of the whole day, for sticking", () => {
    const { blocks } = justify([group("Mon", 0, 40), group("Tue", 40, 42)], 1000, square);
    const [first] = headers(blocks);
    const dayRows = rows(blocks).filter(r => r.tiles.every(t => t.index < 40));
    const last = dayRows[dayRows.length - 1];
    expect(first).toBeDefined();
    expect(last).toBeDefined();
    if (first?.kind !== "header" || last?.kind !== "row") return;
    expect(first.height).toBe(DAY_HEADER);
    expect(first.bottom).toBe(last.top + last.height);
    expect(dayRows.every(r => r.kind === "row" && r.head === blocks.indexOf(first))).toBe(true);
  });

  it("renders the header of a day whose start scrolled far above, and only the rows in view", () => {
    const { blocks } = justify([group("Mon", 0, 8000)], 1000, square);
    const deep = blocks.findIndex(b => b.kind === "row" && b.top > 200000);
    const at = blocks[deep];
    expect(at).toBeDefined();
    if (!at) return;
    expect(firstBlockAt(blocks, at.top)).toBe(deep);
    const shown = blocksToRender(blocks, at.top, at.top + 1000);
    expect(shown[0]).toBe(0);
    expect(shown[1]).toBe(deep);
    expect(shown.length).toBeLessThan(12);
  });

  it("renders every header of a line of short days scrolled half out of view", () => {
    const { blocks } = justify([group("Mon", 0, 1), group("Tue", 1, 2), group("Wed", 2, 200)], 1600, square);
    const row = blocks.findIndex(b => b.kind === "row");
    const at = blocks[row];
    if (at?.kind !== "row") throw new Error("no row");
    expect(blocksToRender(blocks, at.top + 10, at.top + 20).slice(0, 3)).toEqual([0, 1, 2]);
  });

  it("lays out short days on one line, each header until the row's end", () => {
    const { blocks } = justify([group("Mon", 0, 1), group("Tue", 1, 2)], 1600, square);
    const hs = headers(blocks);
    expect(hs).toHaveLength(2);
    const row = rows(blocks)[0];
    if (row?.kind !== "row") throw new Error("no row");
    for (const h of hs) if (h.kind === "header") expect(h.bottom).toBe(row.top + row.height);
    expect(row.head).toBe(0);
  });

  it("has no headers for an ungrouped list", () => {
    const { blocks } = justify([group(null, 0, 30)], 1000, square);
    expect(headers(blocks)).toHaveLength(0);
    expect(rows(blocks).every(r => r.kind === "row" && r.head === -1)).toBe(true);
    expect(rows(blocks)[0]?.top).toBe(0);
  });

  it("makes rows taller as the photo size goes down", () => {
    const small = justify([group("Mon", 0, 60)], 1000, square, 2);
    const big = justify([group("Mon", 0, 60)], 1000, square, 0.5);
    expect(rows(big.blocks)[0]?.height ?? 0).toBeGreaterThan(rows(small.blocks)[0]?.height ?? 0);
    expect(minAspectRatio(1000, 0.5)).toBeCloseTo(2.95);
  });
});
