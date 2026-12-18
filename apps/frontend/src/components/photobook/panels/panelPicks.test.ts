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
  it("opens on the book's album, else on the photos in this book", () => {
    expect(defaultSource("42")).toBe("album:42");
    expect(defaultSource(null)).toBe("book");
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

describe("new text", () => {
  it("never lands on top of an earlier one", () => {
    let document = book;
    const spots = new Set<string>();
    for (let index = 0; index < 5; index += 1) {
      const spot = newTextSpot(document, "p2", 11);
      expect(spot).not.toBeNull();
      if (spot === null) return;
      spots.add(`${spot.x}:${spot.y}`);
      document = addTextItem(document, "p2", { ...spot, size: 11 }).document;
    }
    expect(spots.size).toBe(5);
    expect(newTextSpot(document, "missing", 11)).toBeNull();
  });
});
