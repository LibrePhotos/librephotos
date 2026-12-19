import { PhotoBookDocument, type PhotoBookItem } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { emptyDocument } from "../document/pages";
import { usedPhotoIds } from "../document/query";
import { applyLayout, layoutOfPage, layoutsFor } from "../layout/layouts";
import { pageSizeOf } from "../layout/sizes";
import { appendFilled, reflowAll } from "./bookChanges";
import { addPagesAfter, deleteSpread, deleteSpreadBlock, duplicateSpread } from "./spreadChanges";

const id = (n: number) => `4f1c2d3e-0000-4000-8000-${String(n).padStart(12, "0")}`;

const frame = (itemId: string, photo: string | null, x: number): PhotoBookItem => ({
  id: itemId,
  kind: "photo",
  x,
  y: 30,
  w: 70,
  h: 50,
  photo_id: photo,
  fit: "fill",
  focus_x: 0.5,
  focus_y: 0.5,
  zoom: 1,
  radius: 0,
});

describe("re-flow all pages", () => {
  it("gives every layout page its best layout and leaves free pages alone", () => {
    const start: PhotoBookDocument = {
      ...emptyDocument("a4-landscape"),
      pages: [
        { id: "p1", background: "#ffffff", items: [frame("f1", id(1), 20), frame("f2", id(2), 120)] },
        { id: "p2", background: "#ffffff", items: [frame("f3", id(3), 20)] },
      ],
    };
    const stacked = layoutsFor(2, pageSizeOf(start), start.margin, start.gap).find(layout => layout.id === "stacked");
    const document = stacked === undefined ? start : applyLayout(start, "p1", stacked);
    expect(layoutOfPage(document, "p1")?.id).toBe("stacked");
    const flowed = reflowAll(document, () => 0.6);
    expect(PhotoBookDocument.parse(flowed)).toEqual(flowed);
    expect(layoutOfPage(flowed, "p1")?.id).toBe("side-by-side");
    expect(flowed.pages[1]).toBe(document.pages[1]);
    expect(reflowAll(flowed, () => 0.6)).toBe(flowed);
  });
});

describe("fill from unused photos", () => {
  it("appends pages holding exactly the given photos after the last page", () => {
    const document = emptyDocument("square-30");
    const photos = Array.from({ length: 9 }, (_, index) => ({
      id: id(index + 1),
      aspectRatio: 1.5,
      takenAt: `2026-07-${String(index + 1).padStart(2, "0")}T10:00:00Z`,
    }));
    const result = appendFilled(document, photos);
    expect(PhotoBookDocument.parse(result.document)).toEqual(result.document);
    expect(result.document.pages[0]).toBe(document.pages[0]);
    expect(result.pages).toBe(result.document.pages.length - 1);
    expect(new Set(usedPhotoIds(result.document))).toEqual(new Set(photos.map(photo => photo.id)));
    expect(result.placed).toBe(9);
    const added = result.document.pages.slice(1);
    expect(added.flatMap(page => page.items.filter(item => item.kind === "text"))).toEqual([]);
    for (const page of added) expect(layoutOfPage(result.document, page.id)?.id).not.toBe("full-bleed");
    expect(appendFilled(document, []).document).toBe(document);
  });
});

describe("spread menu", () => {
  const book = (count: number): PhotoBookDocument => ({
    ...emptyDocument("square-21"),
    pages: Array.from({ length: count }, (_, index) => ({ id: `p${index + 1}`, background: "#ffffff", items: [] })),
  });

  it("adds two pages after a spread and moves to them", () => {
    const result = addPagesAfter(book(3), 1);
    expect(result.document.pages).toHaveLength(5);
    expect(result.document.pages.slice(0, 3).map(page => page.id)).toEqual(["p1", "p2", "p3"]);
    expect(result.spread).toBe(2);
  });

  it("duplicates both pages of a spread right after it", () => {
    const document = book(3);
    const result = duplicateSpread(document, 1);
    expect(result.document.pages).toHaveLength(5);
    expect(result.document.pages[3]?.background).toBe(document.pages[1]?.background);
  });

  it("deletes a spread but never the last pages of the book", () => {
    const result = deleteSpread(book(3), 1);
    expect(result.document.pages.map(page => page.id)).toEqual(["p1"]);
    const cover = book(1);
    expect(deleteSpreadBlock(cover, 0)).toBe("only");
    expect(deleteSpread(cover, 0).document).toBe(cover);
  });
});
