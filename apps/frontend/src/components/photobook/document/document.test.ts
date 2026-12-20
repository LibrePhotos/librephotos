import { PhotoBookDocument, type PhotoBookItem, type PhotoBookPage } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { applyLayout, layoutOfPage, layoutsFor } from "../layout/layouts";
import { pageSizeOf } from "../layout/sizes";
import { addTextItem, arrange, duplicateItems, editText, moveItems, removeItems, resizeItem } from "./items";
import {
  addPage,
  duplicatePage,
  emptyDocument,
  movePage,
  removePages,
  setBackground,
  setBookSize,
  setMarginGap,
} from "./pages";
import { addPhotoItems, setFit, setFocus, setPhoto, setRadius, setZoom, swapPhotos } from "./photos";
import { findItem, pageOfItem, usedPhotoIds } from "./query";
import { fitTextHeights } from "./textFit";

const A = "4f1c2d3e-0000-4000-8000-00000000000a";
const B = "4f1c2d3e-0000-4000-8000-00000000000b";
const C = "4f1c2d3e-0000-4000-8000-00000000000c";

function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error("missing");
  return value;
}

const valid = (document: PhotoBookDocument) => expect(PhotoBookDocument.parse(document)).toEqual(document);

const frame = (id: string, photo: string | null, box = { x: 10, y: 10, w: 50, h: 40 }): PhotoBookItem => ({
  id,
  kind: "photo",
  ...box,
  photo_id: photo,
  fit: "fill",
  focus_x: 0.3,
  focus_y: 0.7,
  zoom: 2,
  radius: 0,
});

const page = (id: string, items: PhotoBookItem[] = []): PhotoBookPage => ({ id, background: "#ffffff", items });
const book = (...pages: PhotoBookPage[]): PhotoBookDocument => ({ ...emptyDocument(), pages });
const aspects: Record<string, number> = { [A]: 1.5, [B]: 0.66, [C]: 1 };
const aspectOf = (id: string) => aspects[id] ?? null;

describe("pages", () => {
  it("adds, duplicates, moves and removes pages with unique ids", () => {
    const start = emptyDocument("square-21");
    valid(start);
    const added = addPage(start, 1);
    expect(added.document.pages).toHaveLength(2);
    const copied = duplicatePage(book(page("p1", [frame("f1", A)])), "p1");
    valid(copied.document);
    expect(must(copied.document.pages[1]).items[0]?.id).not.toBe("f1");
    const moved = movePage(copied.document, "p1", 1);
    expect(moved.pages.map(p => p.id)).toEqual([copied.id, "p1"]);
    expect(movePage(moved, "p1", 1)).toBe(moved);
    expect(removePages(moved, ["p1", must(copied.id)])).toBe(moved);
    expect(removePages(moved, ["p1"]).pages).toHaveLength(1);
  });

  it("keeps a full-bleed page at the fold when it changes side", () => {
    const start = book(page("c"), page("l"), page("x", [frame("big", A)]));
    const bleed = must(layoutsFor(1, pageSizeOf(start), start.margin, start.gap)[0]);
    const laid = applyLayout(start, "x", bleed);
    const size = pageSizeOf(laid);
    expect(must(findItem(laid, "big")).item).toMatchObject({ x: 0, w: size.w + 3 });
    const moved = movePage(laid, "x", 1);
    expect(must(findItem(moved, "big")).item).toMatchObject({ x: -3, w: size.w + 3 });
    expect(layoutOfPage(moved, "x")?.id).toBe("full-bleed");
    const back = movePage(moved, "x", 2);
    expect(must(findItem(back, "big")).item).toMatchObject({ x: 0, w: size.w + 3 });
    const removed = removePages(moved, ["c"]);
    expect(must(findItem(removed, "big")).item).toMatchObject({ x: 0 });
    const inserted = addPage(moved, 0).document;
    expect(must(findItem(inserted, "big")).item).toMatchObject({ x: 0 });
    const copy = duplicatePage(moved, "x");
    const copied = must(must(copy.document.pages.find(p => p.id === copy.id)).items[0]);
    expect(copied).toMatchObject({ x: 0, w: size.w + 3 });
    const free = book(page("c"), page("l"), page("r", [frame("drag", A, { x: -40, y: 10, w: 80, h: 40 })]));
    expect(must(findItem(movePage(free, "r", 1), "drag")).item).toMatchObject({ x: -40 });
  });

  it("refuses a page past 200", () => {
    const full = book(...Array.from({ length: 200 }, (_, index) => page(`p${index}`)));
    expect(addPage(full, 0)).toEqual({ document: full, id: null });
  });

  it("sets backgrounds in lower case and ignores bad colours", () => {
    const doc = book(page("a"), page("b"));
    const coloured = setBackground(doc, ["b"], "#ABCDEF");
    expect(coloured.pages.map(p => p.background)).toEqual(["#ffffff", "#abcdef"]);
    expect(setBackground(coloured, "all", "red")).toBe(coloured);
    expect(setBackground(coloured, ["b"], "#abcdef")).toBe(coloured);
  });

  it("keeps a small nudge on a layout page when the page changes sides", () => {
    const size = pageSizeOf(emptyDocument());
    const bleed = must(layoutsFor(1, size, 12, 4, "left").find(layout => layout.id === "full-bleed"));
    const laid = applyLayout(book(page("c"), page("l", [frame("f1", A)])), "l", bleed);
    const nudged = moveItems(laid, ["f1"], 0.3, 0);
    expect(must(findItem(nudged, "f1")).item.x).toBeCloseTo(-2.7);
    const shifted = addPage(nudged, 1).document;
    expect(must(findItem(shifted, "f1")).item).toMatchObject({ x: 0.3, w: size.w + 3 });
    const back = removePages(shifted, [must(shifted.pages[1]).id]);
    expect(must(findItem(back, "f1")).item.x).toBeCloseTo(-2.7);
  });

  it("changes the book size: layout pages keep their layout, free items scale", () => {
    const laid = addPhotoItems(
      book(page("a"), page("b", [frame("f9", C)])),
      "a",
      [{ id: A, aspectRatio: 1.5 }],
      aspectOf
    );
    const resized = setBookSize(laid.document, "a4-portrait", aspectOf);
    valid(resized);
    expect(layoutOfPage(resized, "a")?.id).toBe(layoutOfPage(laid.document, "a")?.id);
    const free = must(findItem(resized, "f9")).item;
    expect(free.w).toBeCloseTo((50 * 210) / 297, 1);
    const wide = layoutsFor(2, pageSizeOf(laid.document), 12, 4).find(layout => layout.id === "side-by-side");
    const pair = applyLayout(book(page("w", [frame("f1", A), frame("f2", A)])), "w", must(wide));
    const tall = setBookSize(pair, "a4-portrait", aspectOf);
    expect(layoutOfPage(tall, "w")?.id).toBe("stacked");
    const scaledOnly = setBookSize(pair, "a4-portrait", () => null);
    expect(layoutOfPage(scaledOnly, "w")).not.toBeNull();
    const spaced = setMarginGap(laid.document, 20, 8);
    expect(spaced.margin).toBe(20);
    expect(layoutOfPage(spaced, "a")).not.toBeNull();
    expect(setMarginGap(spaced, 20, 8)).toBe(spaced);
  });
});

describe("photos", () => {
  it("fills a layout page and re-applies the best layout on a drop", () => {
    const first = addPhotoItems(book(page("a")), "a", [{ id: A, aspectRatio: 1.5 }], aspectOf);
    expect(layoutOfPage(first.document, "a")?.id).toBe("margin");
    const second = addPhotoItems(
      first.document,
      "a",
      [
        { id: B, aspectRatio: 0.66 },
        { id: C, aspectRatio: 1 },
      ],
      aspectOf
    );
    valid(second.document);
    expect(must(second.document.pages[0]).items).toHaveLength(3);
    expect(layoutOfPage(second.document, "a")).not.toBeNull();
    expect(usedPhotoIds(second.document)).toEqual([A, B, C]);
  });

  it("keeps existing texts on top of an added photo", () => {
    const first = addPhotoItems(book(page("a")), "a", [{ id: A, aspectRatio: 1.5 }], aspectOf);
    const texted = addTextItem(first.document, "a", { text: "Hello" }).document;
    const laid = addPhotoItems(texted, "a", [{ id: B, aspectRatio: 0.66 }], aspectOf);
    expect(must(laid.document.pages[0]).items.map(item => item.kind)).toEqual(["photo", "photo", "text"]);
    const free = addTextItem(book(page("b", [frame("f1", A, { x: 3, y: 7, w: 40, h: 40 })])), "b", { text: "Hi" });
    const dropped = addPhotoItems(free.document, "b", [{ id: C, aspectRatio: 1 }], aspectOf, { x: 20, y: 20 });
    expect(must(dropped.document.pages[0]).items.map(item => item.kind)).toEqual(["photo", "photo", "text"]);
  });

  it("places a frame at the point on a free page", () => {
    const free = book(page("a", [frame("f1", A, { x: 3, y: 7, w: 40, h: 40 })]));
    const dropped = addPhotoItems(free, "a", [{ id: B, aspectRatio: 0.5 }], aspectOf, { x: 150, y: 100 });
    valid(dropped.document);
    const added = must(findItem(dropped.document, must(dropped.ids[0]))).item;
    expect(added.x + added.w / 2).toBeCloseTo(150, 0);
    expect(added.h).toBeGreaterThan(added.w);
  });

  it("sets, swaps and adjusts photos", () => {
    const doc = book(page("a", [frame("f1", A)]), page("b", [frame("f2", B)]));
    const set = setPhoto(doc, "f1", C, undefined);
    expect(must(findItem(set, "f1")).item).toMatchObject({ photo_id: C, focus_x: 0.5, focus_y: 0.38, zoom: 1 });
    expect(setPhoto(set, "f1", C, undefined)).toBe(set);
    const faced = setPhoto(doc, "f1", C, { focus: { x: 0.2, y: 0.7 } });
    expect(must(findItem(faced, "f1")).item).toMatchObject({ photo_id: C, focus_x: 0.2, focus_y: 0.7 });
    const swapped = swapPhotos(doc, "f1", "f2");
    expect(must(findItem(swapped, "f1")).item).toMatchObject({ photo_id: B });
    expect(must(findItem(swapped, "f2")).item).toMatchObject({ photo_id: A, focus_x: 0.3 });
    const tuned = setRadius(setZoom(setFocus(setFit(doc, ["f1"], "fit"), "f1", 2, -1), "f1", 20), ["f1"], 4);
    valid(tuned);
    expect(must(findItem(tuned, "f1")).item).toMatchObject({ fit: "fit", focus_x: 1, focus_y: 0, zoom: 8, radius: 4 });
    expect(setFit(doc, ["f1"], "fill")).toBe(doc);
  });
});

describe("items", () => {
  it("moves an item to the facing page when its centre crosses the fold", () => {
    const doc = book(page("cover"), page("left", [frame("f1", A, { x: 250, y: 10, w: 40, h: 40 })]), page("right"));
    const small = moveItems(doc, ["f1"], 10, 0);
    expect(pageOfItem(small, "f1")?.id).toBe("left");
    const crossed = moveItems(doc, ["f1"], 30, 5);
    valid(crossed);
    expect(pageOfItem(crossed, "f1")?.id).toBe("right");
    expect(must(findItem(crossed, "f1")).item).toMatchObject({ x: -17, y: 15 });
    const back = moveItems(crossed, ["f1"], -30, -5);
    expect(must(findItem(back, "f1")).item).toMatchObject({ x: 250, y: 10 });
    expect(pageOfItem(back, "f1")?.id).toBe("left");
    expect(moveItems(doc, ["f1"], 0, 0)).toBe(doc);
  });

  it("keeps an item on the cover when there is no facing page", () => {
    const doc = book(page("cover", [frame("f1", A, { x: 10, y: 10, w: 40, h: 40 })]));
    expect(pageOfItem(moveItems(doc, ["f1"], -100, 0), "f1")?.id).toBe("cover");
  });

  it("adds, edits, resizes, arranges, duplicates and removes items", () => {
    const withText = addTextItem(book(page("a", [frame("f1", A), frame("f2", B)])), "a", { text: "Hi" });
    valid(withText.document);
    const id = must(withText.ids[0]);
    const edited = editText(withText.document, id, { size: 999, colour: "#FF0000", h: 30 });
    expect(must(findItem(edited, id)).item).toMatchObject({ size: 200, colour: "#ff0000", h: 30 });
    expect(editText(edited, id, { size: 200 })).toBe(edited);
    const resized = resizeItem(edited, id, { x: 1, y: 2, w: 0.5, h: 99 });
    expect(must(findItem(resized, id)).item).toMatchObject({ x: 1, y: 2, w: 5, h: 30 });
    const resizedPhoto = resizeItem(resized, "f1", { x: 1.234, y: 2, w: 3, h: 70 });
    expect(must(findItem(resizedPhoto, "f1")).item).toMatchObject({ x: 1.23, w: 5, h: 70 });
    const front = arrange(resizedPhoto, "f1", "front");
    expect(must(front.pages[0]).items.map(item => item.id)).toEqual(["f2", id, "f1"]);
    expect(arrange(front, "f1", "forward")).toBe(front);
    expect(must(arrange(front, "f1", "back").pages[0]).items[0]?.id).toBe("f1");
    const copies = duplicateItems(front, ["f1", "f2"]);
    valid(copies.document);
    expect(copies.ids).toHaveLength(2);
    const removed = removeItems(copies.document, [...copies.ids, id]);
    expect(must(removed.pages[0]).items.map(item => item.id)).toEqual(["f2", "f1"]);
    expect(removeItems(removed, ["nope"])).toBe(removed);
  });

  it("fits text heights to their lines", () => {
    const withText = addTextItem(book(page("a")), "a", { text: "one two three four", w: 20, size: 10 });
    const measure = (text: string) => text.length * 50;
    const fitted = fitTextHeights(withText.document, measure);
    const item = must(findItem(fitted, must(withText.ids[0]))).item;
    expect(item.h).toBeGreaterThan(8);
    expect(fitTextHeights(fitted, measure)).toBe(fitted);
  });
});
