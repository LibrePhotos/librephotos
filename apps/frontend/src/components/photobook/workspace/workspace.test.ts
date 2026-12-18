import type { PhotoBookDocument, PhotoBookTextItem } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { emptyDocument } from "../document/pages";
import { START } from "../editor/selection";
import {
  addPagesAfter,
  deleteSpread,
  movedSpreadOrder,
  moveSpread,
  spreadNumbers,
  spreadPageIds,
} from "../strip/stripOrder";
import { bookKeyAction } from "./bookKeys";
import { copiedItems, pasteItems } from "./clipboard";
import { floatingSpot } from "./FloatingToolbar";
import { targetPageOf } from "./targetPage";
import { pageIndexFor } from "./usePhonePage";

const text = (id: string, x = 10): PhotoBookTextItem => ({
  id,
  kind: "text",
  x,
  y: 10,
  w: 50,
  h: 8,
  text: id,
  font: "sans",
  size: 12,
  colour: "#000000",
  align: "left",
  bold: false,
  italic: false,
});

const pages = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `p${index}`, background: "#ffffff", items: [text(`t${index}`)] }));
const book = (count: number): PhotoBookDocument => ({ ...emptyDocument("square-21"), pages: pages(count) });

describe("target page", () => {
  const doc = book(5);
  it("is the page of the selection first", () => {
    expect(targetPageOf(doc, { spread: 1, items: ["t2"] }, "p1")).toBe("p2");
  });
  it("then the page last clicked on the current spread, then the spread's first page", () => {
    expect(targetPageOf(doc, { spread: 1, items: [] }, "p2")).toBe("p2");
    expect(targetPageOf(doc, { spread: 1, items: [] }, "p4")).toBe("p1");
    expect(targetPageOf(doc, { spread: 0, items: [] }, null)).toBe("p0");
    expect(targetPageOf(doc, { ...START, spread: 2 }, null)).toBe("p3");
  });
});

describe("keys", () => {
  const press = (key: string, more: Partial<Record<"ctrlKey" | "metaKey" | "shiftKey" | "altKey", boolean>> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...more,
  });
  it("maps the editing keys", () => {
    expect(bookKeyAction(press("z", { ctrlKey: true }), false)).toEqual({ kind: "undo" });
    expect(bookKeyAction(press("Z", { ctrlKey: true, shiftKey: true }), false)).toEqual({ kind: "redo" });
    expect(bookKeyAction(press("y", { metaKey: true }), false)).toEqual({ kind: "redo" });
    expect(bookKeyAction(press("Backspace"), true)).toEqual({ kind: "delete" });
    expect(bookKeyAction(press("T"), false)).toEqual({ kind: "addText" });
    expect(bookKeyAction(press("0"), false)).toEqual({ kind: "fit" });
    expect(bookKeyAction(press("q"), false)).toBeNull();
  });
  it("nudges a selection, resizes with shift+alt and pages without one", () => {
    expect(bookKeyAction(press("ArrowLeft"), true)).toEqual({ kind: "nudge", dx: -1, dy: 0 });
    expect(bookKeyAction(press("ArrowDown", { shiftKey: true }), true)).toEqual({ kind: "nudge", dx: 0, dy: 10 });
    expect(bookKeyAction(press("ArrowRight", { shiftKey: true, altKey: true }), true)).toEqual({
      kind: "grow",
      dw: 1,
      dh: 0,
    });
    expect(bookKeyAction(press("ArrowRight", { altKey: true }), true)).toEqual({ kind: "spread", step: 1 });
    expect(bookKeyAction(press("ArrowLeft"), false)).toEqual({ kind: "spread", step: -1 });
    expect(bookKeyAction(press("ArrowUp"), false)).toBeNull();
    expect(bookKeyAction(press("PageDown"), false)).toEqual({ kind: "spread", step: 1 });
  });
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

describe("copy and paste", () => {
  it("pastes copies with fresh ids, offset when they would land on the originals", () => {
    const doc = book(3);
    const copied = copiedItems(doc, ["t1"]);
    const same = pasteItems(doc, "p1", copied);
    const pasted = same.document.pages[1]?.items.find(item => item.id === same.ids[0]);
    expect(pasted).toMatchObject({ x: 15, y: 15, text: "t1" });
    const other = pasteItems(doc, "p2", copied);
    expect(other.document.pages[2]?.items.find(item => item.id === other.ids[0])).toMatchObject({ x: 15 });
    const elsewhere = pasteItems(doc, "p0", [text("t9", 80)]);
    expect(elsewhere.document.pages[0]?.items.at(-1)).toMatchObject({ x: 80, y: 10 });
    expect(pasteItems(doc, "missing", copied).document).toBe(doc);
  });
});

describe("phone", () => {
  it("keeps the shown page on the current spread", () => {
    expect(pageIndexFor(2, 1, 5)).toBe(2);
    expect(pageIndexFor(0, 2, 5)).toBe(3);
    expect(pageIndexFor(9, 0, 5)).toBe(0);
  });
  it("keeps the floating toolbar on screen, below the selection or else above it", () => {
    const bar = { width: 200, height: 48 };
    const area = { width: 390, height: 600 };
    expect(floatingSpot({ left: 10, top: 100, right: 60, bottom: 200 }, bar, area)).toEqual({ x: 108, y: 212 });
    expect(floatingSpot({ left: 300, top: 400, right: 390, bottom: 580 }, bar, area)).toEqual({ x: 282, y: 340 });
  });
});
