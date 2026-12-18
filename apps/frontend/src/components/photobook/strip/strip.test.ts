import type { PhotoBookDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { emptyDocument } from "../document/pages";
import {
  addPagesAfter,
  deleteSpread,
  duplicateSpread,
  moveSpread,
  spreadBlocks,
  spreadPageIds,
} from "../panels/spreadChanges";
import { previewIndex, roomForPages, spreadNumbers } from "./stripOrder";

const book = (count: number): PhotoBookDocument => ({
  ...emptyDocument("square-21"),
  pages: Array.from({ length: count }, (_, index) => ({ id: `p${index}`, background: "#ffffff", items: [] })),
});

const pairs = (document: PhotoBookDocument) => spreadPageIds(document).map(group => group.join("|"));

const keepsPartners = (before: PhotoBookDocument, after: PhotoBookDocument) => {
  const known = new Set(after.pages.map(page => page.id));
  const kept = pairs(before).filter(pair => pair.includes("|") && pair.split("|").every(id => known.has(id)));
  const now = new Set(pairs(after));
  return kept.filter(pair => !now.has(pair));
};

describe("spread changes", () => {
  it("moves a spread's two pages together and keeps the cover first", () => {
    const moved = moveSpread(book(7), 3, 1);
    expect(moved.document.pages.map(page => page.id)).toEqual(["p0", "p5", "p6", "p1", "p2", "p3", "p4"]);
    expect(moved.spread).toBe(1);
    const toFront = moveSpread(book(7), 2, 0).document;
    expect(toFront.pages.map(page => page.id)).toEqual(["p0", "p3", "p4", "p1", "p2", "p5", "p6"]);
  });

  it("never moves the cover or a single last page, nor anything past it", () => {
    const odd = book(6);
    expect(pairs(odd)).toEqual(["p0", "p1|p2", "p3|p4", "p5"]);
    expect(moveSpread(odd, 0, 2).document).toBe(odd);
    expect(moveSpread(odd, 3, 1).document).toBe(odd);
    const past = moveSpread(odd, 1, 3);
    expect(pairs(past.document)).toEqual(["p0", "p3|p4", "p1|p2", "p5"]);
    expect(spreadBlocks(odd, 3).move).toBe("last");
    expect(spreadBlocks(odd, 0).move).toBe("cover");
  });

  it("keeps every partner after any duplicate, delete or move", () => {
    for (const count of [5, 6, 7, 8]) {
      const start = book(count);
      for (let spread = 0; spread < spreadPageIds(start).length; spread += 1) {
        for (const change of [duplicateSpread, deleteSpread, addPagesAfter]) {
          expect(keepsPartners(start, change(start, spread).document)).toEqual([]);
        }
        for (let to = 0; to < spreadPageIds(start).length; to += 1) {
          expect(keepsPartners(start, moveSpread(start, spread, to).document)).toEqual([]);
        }
      }
    }
  });

  it("refuses to duplicate or delete the cover", () => {
    const start = book(5);
    expect(duplicateSpread(start, 0).document).toBe(start);
    expect(deleteSpread(start, 0).document).toBe(start);
    expect(spreadBlocks(start, 0)).toEqual({ duplicate: "cover", remove: "cover", move: "cover" });
    expect(spreadBlocks(book(1), 0).remove).toBe("only");
  });

  it("adds both pages or none when the book is full", () => {
    const full = book(199);
    expect(addPagesAfter(full, 1).document).toBe(full);
    expect(duplicateSpread(full, 1).document).toBe(full);
    expect(spreadBlocks(full, 1).duplicate).toBe("full");
  });

  it("labels spreads, adds two pages after one and deletes a whole spread", () => {
    expect(spreadNumbers(0, 6)).toEqual([]);
    expect(spreadNumbers(2, 6)).toEqual([3, 4]);
    expect(spreadNumbers(3, 6)).toEqual([5]);
    const added = addPagesAfter(book(5), 1);
    expect(added.document.pages).toHaveLength(7);
    expect(added.spread).toBe(2);
    expect(added.document.pages.slice(0, 3).map(page => page.id)).toEqual(["p0", "p1", "p2"]);
    expect(deleteSpread(book(5), 1).document.pages.map(page => page.id)).toEqual(["p0", "p3", "p4"]);
  });

  it("renumbers the spreads while one is dragged", () => {
    expect([0, 1, 2, 3, 4].map(index => previewIndex(index, 1, 3))).toEqual([0, 3, 1, 2, 4]);
    expect([0, 1, 2, 3, 4].map(index => previewIndex(index, 3, 1))).toEqual([0, 2, 3, 1, 4]);
    expect(previewIndex(2, 2, 2)).toBe(2);
  });
});

describe("room for more pages", () => {
  it("allows two more pages only while the book stays within its limit", () => {
    expect(roomForPages(198)).toBe(true);
    expect(roomForPages(199)).toBe(false);
    expect(roomForPages(200)).toBe(false);
  });
});
