import { PhotoBookDocument, type PhotoBookItem } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { emptyDocument } from "../document/pages";
import { findItem } from "../document/query";
import { alignItems, distributeItems } from "./alignItems";

const box = (id: string, x: number, y: number, w: number, h: number): PhotoBookItem => ({
  id,
  kind: "photo",
  x,
  y,
  w,
  h,
  photo_id: null,
  fit: "fill",
  focus_x: 0.5,
  focus_y: 0.5,
  zoom: 1,
  radius: 0,
});

const book = (left: PhotoBookItem[], right: PhotoBookItem[] = []): PhotoBookDocument => ({
  ...emptyDocument("square-30"),
  pages: [
    { id: "cover", background: "#ffffff", items: [] },
    { id: "p1", background: "#ffffff", items: left },
    { id: "p2", background: "#ffffff", items: right },
  ],
});

const at = (document: PhotoBookDocument, id: string) => {
  const found = findItem(document, id);
  return found === null ? null : { page: found.page.id, x: found.item.x, y: found.item.y };
};

describe("align", () => {
  const start = book([box("a", 20, 30, 40, 40), box("b", 80, 90, 60, 20), box("c", 50, 150, 20, 60)]);

  it("lines up left edges, centres and bottoms", () => {
    const left = alignItems(start, ["a", "b", "c"], "left");
    expect(PhotoBookDocument.parse(left)).toEqual(left);
    expect(["a", "b", "c"].map(id => at(left, id)?.x)).toEqual([20, 20, 20]);
    const centre = alignItems(start, ["a", "b"], "centre");
    expect(at(centre, "a")?.x).toBe(60);
    expect(at(centre, "b")?.x).toBe(50);
    const bottom = alignItems(start, ["a", "c"], "bottom");
    expect(at(bottom, "a")?.y).toBe(170);
    expect(at(bottom, "c")?.y).toBe(150);
  });

  it("works across the fold in spread coordinates", () => {
    const document = book([box("a", 200, 30, 40, 40)], [box("b", 10, 90, 40, 40)]);
    const right = alignItems(document, ["a", "b"], "right");
    expect(at(right, "a")).toEqual({ page: "p2", x: 10, y: 30 });
    expect(at(right, "b")).toEqual({ page: "p2", x: 10, y: 90 });
  });

  it("leaves one item alone", () => {
    expect(alignItems(start, ["a"], "top")).toBe(start);
  });
});

describe("distribute", () => {
  it("spaces three or more items evenly, keeping the outer ones", () => {
    const document = book([box("a", 20, 20, 20, 20), box("b", 45, 60, 40, 20), box("c", 160, 20, 20, 20)]);
    const spaced = distributeItems(document, ["c", "a", "b"], "horizontal");
    expect(at(spaced, "a")?.x).toBe(20);
    expect(at(spaced, "b")?.x).toBe(80);
    expect(at(spaced, "c")?.x).toBe(160);
    expect(at(spaced, "b")?.y).toBe(60);
  });

  it("needs three items", () => {
    const document = book([box("a", 20, 20, 20, 20), box("b", 45, 60, 40, 20)]);
    expect(distributeItems(document, ["a", "b"], "vertical")).toBe(document);
  });
});
