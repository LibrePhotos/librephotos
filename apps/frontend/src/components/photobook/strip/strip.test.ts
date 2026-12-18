import type { PhotoBookDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { emptyDocument } from "../document/pages";
import { addPagesAfter, deleteSpread, movedSpreadOrder, moveSpread, spreadNumbers, spreadPageIds } from "./stripOrder";

const book = (count: number): PhotoBookDocument => ({
  ...emptyDocument("square-21"),
  pages: Array.from({ length: count }, (_, index) => ({ id: `p${index}`, background: "#ffffff", items: [] })),
});

describe("page strip", () => {
  it("moves a spread's two pages together and keeps the cover first", () => {
    const groups = spreadPageIds(book(7));
    expect(groups).toEqual([["p0"], ["p1", "p2"], ["p3", "p4"], ["p5", "p6"]]);
    expect(movedSpreadOrder(groups, 3, 1)).toEqual(["p0", "p5", "p6", "p1", "p2", "p3", "p4"]);
    expect(movedSpreadOrder(groups, 1, 2)).toEqual(["p0", "p3", "p4", "p1", "p2", "p5", "p6"]);
    expect(movedSpreadOrder(groups, 2, 0)).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6"]);
    expect(moveSpread(book(7), 3, 1).pages.map(page => page.id)).toEqual(["p0", "p5", "p6", "p1", "p2", "p3", "p4"]);
  });
  it("labels spreads, adds two pages after one and deletes a whole spread", () => {
    expect(spreadNumbers(0, 6)).toEqual([]);
    expect(spreadNumbers(2, 6)).toEqual([3, 4]);
    expect(spreadNumbers(3, 6)).toEqual([5]);
    const added = addPagesAfter(book(5), 1);
    expect(added.document.pages).toHaveLength(7);
    expect(added.spread).toBe(2);
    expect(added.document.pages.slice(0, 3).map(page => page.id)).toEqual(["p0", "p1", "p2"]);
    expect(deleteSpread(book(5), 1).pages.map(page => page.id)).toEqual(["p0", "p3", "p4"]);
  });
});
