import type { PhotoBookDocument, PhotoBookItem } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { addTextItem } from "../document/items";
import { emptyDocument } from "../document/pages";
import { START } from "../editor/selection";
import { frameToFill, targetPageOf } from "../toolbar/selected";
import { defaultSource } from "./photoSource";
import { newTextSpot } from "./textSpot";

const frame = (id: string): PhotoBookItem => ({
  id,
  kind: "photo",
  x: 20,
  y: 20,
  w: 100,
  h: 80,
  photo_id: null,
  fit: "fill",
  focus_x: 0.5,
  focus_y: 0.5,
  zoom: 1,
  radius: 0,
});

const book: PhotoBookDocument = {
  ...emptyDocument("square-30"),
  pages: [
    { id: "cover", background: "#ffffff", items: [] },
    { id: "p1", background: "#ffffff", items: [frame("f1")] },
    { id: "p2", background: "#ffffff", items: [] },
  ],
};

describe("Photos panel source", () => {
  it("opens on the book's album, else on the photos in this book, and an empty book on the library", () => {
    expect(defaultSource("42", false)).toBe("album:42");
    expect(defaultSource("42", true)).toBe("album:42");
    expect(defaultSource(null, false)).toBe("book");
    expect(defaultSource(null, true)).toBe("library");
  });
});

describe("click on a photo", () => {
  it("fills the selected frame, with nothing selected it goes to the target page", () => {
    const selected = { ...START, spread: 1, items: ["f1"] };
    expect(frameToFill(book, selected)).toBe("f1");
    expect(frameToFill(book, { ...START, spread: 1 })).toBeNull();
    expect(targetPageOf(book, { ...START, spread: 1 }, "p2")).toBe("p2");
    expect(targetPageOf(book, selected, "p2")).toBe("p2");
    expect(targetPageOf(book, { ...START, spread: 1 }, "cover")).toBe("p1");
  });
});

const photo = (id: string, box: Readonly<{ x: number; y: number; w: number; h: number }>): PhotoBookItem => ({
  ...frame(id),
  ...box,
});

const withPage = (items: PhotoBookItem[]): PhotoBookDocument => ({
  ...book,
  pages: [...book.pages.slice(0, 2), { id: "p2", background: "#ffffff", items }],
});

const inside = (a: Readonly<{ x: number; y: number; w: number; h: number }>, b: typeof a) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("new text", () => {
  it("sits in the middle of an empty page in ink", () => {
    const spot = newTextSpot(book, "p2", 28);
    expect(spot).not.toBeNull();
    if (spot === null) return;
    expect(spot.x + spot.w / 2).toBeCloseTo(150, 0);
    expect(spot.colour).toBe("#1b1b1f");
  });

  it("takes the free paper beside the photos", () => {
    const document = withPage([photo("a", { x: 12, y: 12, w: 276, h: 180 })]);
    const spot = newTextSpot(document, "p2", 16);
    expect(spot).not.toBeNull();
    if (spot === null) return;
    expect(spot.y).toBeGreaterThanOrEqual(192);
    expect(spot.y).toBeLessThanOrEqual(288);
    expect(spot.colour).toBe("#1b1b1f");
  });

  it("starts white when the page is covered by photos", () => {
    const document = withPage([
      photo("a", { x: 0, y: 0, w: 150, h: 300 }),
      photo("b", { x: 150, y: 0, w: 150, h: 300 }),
    ]);
    const spot = newTextSpot(document, "p2", 28);
    expect(spot?.colour).toBe("#ffffff");
  });

  it("stays inside one photo on a covered page, so no word falls into the gap", () => {
    const left = photo("a", { x: 12, y: 12, w: 136, h: 276 });
    const right = photo("b", { x: 152, y: 12, w: 136, h: 276 });
    const document = { ...withPage([left, right]), margin: 12 };
    const first = newTextSpot(document, "p2", 28);
    expect(first).not.toBeNull();
    if (first === null) return;
    expect(first.x).toBeGreaterThanOrEqual(left.x);
    expect(first.x + first.w).toBeLessThanOrEqual(left.x + left.w);
    expect(first.colour).toBe("#ffffff");
    const next = newTextSpot(addTextItem(document, "p2", { ...first, size: 28 }).document, "p2", 28);
    expect(next?.y).not.toBe(first.y);
  });

  it("never lands on top of an earlier one", () => {
    let document = withPage([photo("a", { x: 12, y: 12, w: 276, h: 200 })]);
    for (let index = 0; index < 8; index += 1) {
      const spot = newTextSpot(document, "p2", 28);
      expect(spot).not.toBeNull();
      if (spot === null) return;
      document = addTextItem(document, "p2", { ...spot, size: 28 }).document;
    }
    const items = document.pages[2]?.items ?? [];
    const texts = items.filter(item => item.kind === "text");
    expect(texts).toHaveLength(8);
    texts.forEach((a, i) => texts.slice(i + 1).forEach(b => expect(inside(a, b)).toBe(false)));
    const onPaper = texts.filter(text => !inside(text, items[0] ?? text));
    expect(onPaper.length).toBeGreaterThan(0);
    texts.forEach(text =>
      expect(text.kind === "text" && text.colour).toBe(inside(text, items[0] ?? text) ? "#ffffff" : "#1b1b1f")
    );
    expect(newTextSpot(document, "missing", 11)).toBeNull();
  });
});
