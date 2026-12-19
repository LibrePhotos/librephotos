import type { PhotoBookDocument, PhotoBookPhotoItem } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import {
  canUndo,
  createHistory,
  historyReducer,
  type History,
  type HistoryAction,
} from "../../videoeditor/history/history";
import { emptyDocument } from "../document/pages";
import { START, type BookSelection } from "../editor/selection";
import { createDragStore } from "./dragStore";
import { insertPreview } from "./dropPreview";
import { marqueeBox, marqueeHits, nudgeOf, proportionalBox, resizedBox, snapMove, unionBox } from "./geometry";
import { moveGesture, resizeGesture, type GestureCommands } from "./gestures";
import { pageSheet, spreadSheet } from "./sheet";
import { anchorAt, anchorShift, clampZoom, fitPxPerMm, percentOf } from "./zoom";

const frame = (id: string, x: number, y: number): PhotoBookPhotoItem => ({
  id,
  kind: "photo",
  x,
  y,
  w: 40,
  h: 30,
  photo_id: null,
  fit: "fill",
  focus_x: 0.5,
  focus_y: 0.5,
  zoom: 1,
  radius: 0,
});

const FREE = { free: true, keepRatio: false };

const book: PhotoBookDocument = {
  ...emptyDocument("square-21"),
  pages: [
    { id: "p1", background: "#ffffff", items: [] },
    { id: "p2", background: "#ffffff", items: [frame("f1", 20, 20), frame("f2", 100, 100)] },
    { id: "p3", background: "#ffffff", items: [] },
  ],
};

type Book = History<PhotoBookDocument, BookSelection>;

function recorder(start: PhotoBookDocument) {
  const state = { history: createHistory<PhotoBookDocument, BookSelection>(start, START) as Book };
  const dispatch = (action: HistoryAction<PhotoBookDocument, BookSelection>) => {
    state.history = historyReducer(state.history, action);
  };
  const commands: GestureCommands = {
    begin: () => dispatch({ type: "begin" }),
    preview: (change, selection) => dispatch({ type: "preview", change, selection }),
    end: () => dispatch({ type: "end" }),
  };
  const undo = () => dispatch({ type: "undo" });
  return { state, commands, undo };
}

const snap = { others: [], page: { w: 210, h: 210 }, margin: 12, tolerance: 0 };

describe("drag gestures", () => {
  it("make exactly one history step however many pointer moves there are", () => {
    const { state, commands, undo } = recorder(book);
    const store = createDragStore();
    const gesture = moveGesture(commands, store, ["f1"], { x: 20, y: 20, w: 40, h: 30 }, snap);
    for (let step = 1; step <= 30; step += 1) gesture.move(step, step / 2, FREE);
    expect(state.history.present.document).toBe(book);
    expect(gesture.finish()).toBe(true);
    expect(state.history.past).toHaveLength(1);
    const moved = state.history.present.document.pages[1]?.items[0];
    expect([moved?.x, moved?.y]).toEqual([50, 35]);
    expect(store.get()).toBeNull();
    undo();
    expect(state.history.present.document).toBe(book);
    expect(canUndo(state.history)).toBe(false);
  });

  it("leaves no step when the pointer never moved or the drag was cancelled", () => {
    const { state, commands } = recorder(book);
    const store = createDragStore();
    expect(moveGesture(commands, store, ["f1"], { x: 20, y: 20, w: 40, h: 30 }, snap).finish()).toBe(false);
    const cancelled = moveGesture(commands, store, ["f1"], { x: 20, y: 20, w: 40, h: 30 }, snap);
    cancelled.move(10, 10, FREE);
    cancelled.cancel();
    expect(cancelled.finish()).toBe(false);
    expect(state.history.past).toHaveLength(0);
  });

  it("resizes from a corner in one step, in the item's own page coordinates", () => {
    const { state, commands } = recorder(book);
    const target = {
      id: "f1",
      kind: "photo" as const,
      side: "left" as const,
      box: { x: 20, y: 20, w: 40, h: 30 },
      pageW: 210,
    };
    const gesture = resizeGesture(commands, createDragStore(), target, "se", snap);
    gesture.move(5, 10, FREE);
    gesture.move(10, 20, FREE);
    gesture.finish();
    expect(state.history.past).toHaveLength(1);
    expect(state.history.present.document.pages[1]?.items[0]).toMatchObject({ x: 20, y: 20, w: 50, h: 50 });
  });

  it("moves an item over the fold onto the facing page", () => {
    const { state, commands } = recorder(book);
    const gesture = moveGesture(commands, createDragStore(), ["f1"], { x: 20, y: 20, w: 40, h: 30 }, snap);
    gesture.move(200, 0, FREE);
    gesture.finish();
    const [left, right] = [state.history.present.document.pages[1], state.history.present.document.pages[2]];
    expect(left?.items.map(item => item.id)).toEqual(["f2"]);
    expect(right?.items[0]).toMatchObject({ id: "f1", x: 10 });
  });
});

describe("canvas geometry", () => {
  it("resizes from each edge and keeps the minimum size", () => {
    const box = { x: 10, y: 10, w: 40, h: 30 };
    expect(resizedBox(box, "nw", 5, 5)).toEqual({ x: 15, y: 15, w: 35, h: 25 });
    expect(resizedBox(box, "e", -100, 0)).toEqual({ x: 10, y: 10, w: 5, h: 30 });
    expect(resizedBox(box, "n", 0, 100)).toEqual({ x: 10, y: 35, w: 40, h: 5 });
  });

  it("snaps a move to the page margin and reports the guide", () => {
    const moved = snapMove({ x: 20, y: 20, w: 40, h: 30 }, -6, 0, { ...snap, tolerance: 3 });
    expect(moved.dx).toBe(-8);
    expect(moved.guides.some(guide => guide.axis === "x" && guide.at === 12)).toBe(true);
  });

  it("unites boxes", () => {
    expect(
      unionBox([
        { x: 0, y: 0, w: 10, h: 10 },
        { x: 20, y: 5, w: 5, h: 20 },
      ])
    ).toEqual({ x: 0, y: 0, w: 25, h: 25 });
    expect(unionBox([])).toBeNull();
    expect(nudgeOf("ArrowUp", true)).toEqual({ x: 0, y: -10 });
    expect(nudgeOf("a", false)).toBeNull();
  });

  it("crops the cover and a single page to the pages that exist", () => {
    expect(spreadSheet(book, 0)).toMatchObject({ left: null, windowX: 210, windowW: 210 });
    expect(spreadSheet(book, 1)).toMatchObject({ windowX: 0, windowW: 420 });
    expect(pageSheet(book, "p3")).toMatchObject({ windowX: 210, windowW: 210 });
    expect(spreadSheet(book, 5)).toBeNull();
  });
});

describe("zoom", () => {
  it("fits the sheet into the space and keeps the point under the pointer", () => {
    expect(fitPxPerMm({ width: 1000, height: 500 }, { windowW: 420, pageH: 210 }, { x: 40, y: 40 })).toBeCloseTo(2);
    const anchor = anchorAt({ x: 500, y: 300 }, { left: 300, top: 200 }, 1);
    expect(anchorShift(anchor, { left: 300, top: 200 }, 1)).toEqual({ x: 0, y: 0 });
    expect(anchorShift(anchor, { left: 100, top: 100 }, 2)).toEqual({ x: 0, y: 0 });
    expect(anchorShift(anchor, { left: 300, top: 200 }, 2)).toEqual({ x: 200, y: 100 });
    expect(anchorShift({ ...anchor, target: { x: 520, y: 300 } }, { left: 300, top: 200 }, 1)).toEqual({
      x: -20,
      y: 0,
    });
    expect(clampZoom(20)).toBe(6);
    expect(clampZoom(0.2)).toBe(1);
    expect(percentOf(96 / 25.4)).toBe(100);
  });

  it("keeps the proportions on a corner resize with Shift", () => {
    const start = { x: 10, y: 10, w: 40, h: 20 };
    const grown = proportionalBox(start, "se", 20, 2);
    expect(grown.w / grown.h).toBeCloseTo(2);
    expect(grown).toMatchObject({ x: 10, y: 10, w: 60 });
    const fromTopLeft = proportionalBox(start, "nw", -10, 0);
    expect(fromTopLeft.x + fromTopLeft.w).toBeCloseTo(50);
    expect(fromTopLeft.y + fromTopLeft.h).toBeCloseTo(30);
    expect(fromTopLeft.w / fromTopLeft.h).toBeCloseTo(2);
    expect(proportionalBox(start, "e", 5, 9)).toEqual({ x: 10, y: 10, w: 45, h: 20 });
  });

  it("selects every item the marquee touches", () => {
    const items = [
      { item: frame("a", 0, 0), pageId: "p", side: "left" as const, box: { x: 0, y: 0, w: 40, h: 30 } },
      { item: frame("b", 0, 0), pageId: "p", side: "left" as const, box: { x: 100, y: 100, w: 40, h: 30 } },
    ];
    expect(marqueeHits(items, marqueeBox({ x: 50, y: 50 }, { x: 30, y: 20 }))).toEqual(["a"]);
    expect(marqueeHits(items, marqueeBox({ x: -5, y: -5 }, { x: 200, y: 200 }))).toEqual(["a", "b"]);
    expect(marqueeHits(items, marqueeBox({ x: 50, y: 50 }, { x: 60, y: 60 }))).toEqual([]);
  });

  it("previews the frames a drop on an empty page will make", () => {
    const empty = { ...book, pages: book.pages.map(page => ({ ...page, items: [] })) };
    const pageId = empty.pages[1]?.id ?? "";
    const boxes = insertPreview(empty, pageId, 210, { x: 105, y: 105 });
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.every(box => box.x >= 210)).toBe(true);
  });
});
