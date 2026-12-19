import { PhotoBookDocument, type PhotoBookPage } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { applyLayout, bestLayout, layoutOfPage, layoutsFor, nextLayout } from "./layouts";
import { effectiveDpi, lowResolutionItems, panFocus, photoPlacement, zoomAt } from "./placement";
import { mmToPt, pageSizeOf } from "./sizes";
import { snapBox } from "./snapping";
import { facingPage, fromSpread, sideAtCentre, spreadBounds, spreadOfPage, spreadsOf, toSpread } from "./spreads";

function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error("missing");
  return value;
}

const PHOTO = "4f1c2d3e-0000-4000-8000-000000000001";
const page = (id: string, items: PhotoBookPage["items"] = []): PhotoBookPage => ({ id, background: "#ffffff", items });
const book = (pages: PhotoBookPage[]): PhotoBookDocument => ({
  version: 1,
  size: "a4-landscape",
  margin: 12,
  gap: 4,
  pages,
});
const photoInfo = (width: number | null, height: number | null) => ({
  image_hash: "h",
  thumbnail_version: 1,
  width,
  height,
  taken_at: null,
  place: null,
  caption: null,
  available: true,
  focus: null,
});

describe("sizes", () => {
  it("measures pages in millimetres and converts to points", () => {
    expect(pageSizeOf({ size: "letter-landscape" })).toEqual({ w: 279.4, h: 215.9 });
    expect(mmToPt(25.4)).toBeCloseTo(72);
  });
});

describe("spreads", () => {
  it("puts the first page alone on the right, pairs the rest and leaves a last page on the left", () => {
    const doc = book(["a", "b", "c", "d"].map(id => page(id)));
    const spreads = spreadsOf(doc);
    expect(spreads.map(spread => [spread.left?.id ?? null, spread.right?.id ?? null])).toEqual([
      [null, "a"],
      ["b", "c"],
      ["d", null],
    ]);
    expect(spreadOfPage(doc, "c")?.index).toBe(1);
    expect(facingPage(doc, "b")?.id).toBe("c");
    expect(facingPage(doc, "a")).toBeNull();
    expect(facingPage(doc, "d")).toBeNull();
    expect(spreadBounds(must(spreads[0]), 297)).toEqual({ x: 297, w: 297 });
  });

  it("converts boxes between page and spread and finds the side by the centre", () => {
    const box = { x: 10, y: 5, w: 20, h: 20 };
    expect(fromSpread(toSpread(box, "right", 297), "right", 297)).toEqual(box);
    expect(sideAtCentre({ x: 280, y: 0, w: 20, h: 10 }, 297)).toBe("left");
    expect(sideAtCentre({ x: 290, y: 0, w: 20, h: 10 }, 297)).toBe("right");
  });
});

describe("photoPlacement", () => {
  it("covers a frame and keeps the focus at the centre, moved as little as needed", () => {
    const frame = { w: 100, h: 100 };
    const centred = photoPlacement(
      frame,
      { width: 2000, height: 1000 },
      { fit: "fill", focus_x: 0.5, focus_y: 0.5, zoom: 1 }
    );
    expect(centred.photo).toEqual({ x: -50, y: 0, w: 200, h: 100 });
    expect(centred.source).toEqual({ x: 500, y: 0, w: 1000, h: 1000 });
    const left = photoPlacement(
      frame,
      { width: 2000, height: 1000 },
      { fit: "fill", focus_x: 0, focus_y: 0.5, zoom: 1 }
    );
    expect(left.photo.x).toBe(0);
  });

  it("shows the whole photo in fit mode", () => {
    const placement = photoPlacement(
      { w: 100, h: 100 },
      { width: 2000, height: 1000 },
      { fit: "fit", focus_x: 0, focus_y: 0, zoom: 4 }
    );
    expect(placement.photo).toEqual({ x: 0, y: 25, w: 100, h: 50 });
    expect(placement.source).toEqual({ x: 0, y: 0, w: 2000, h: 1000 });
  });

  it("pans and zooms within the photo", () => {
    const frame = { w: 100, h: 100 };
    const photo = { width: 2000, height: 1000 };
    const look = { fit: "fill" as const, focus_x: 0.5, focus_y: 0.5, zoom: 1 };
    expect(panFocus(frame, photo, look, 25, 0).focus_x).toBe(0.375);
    expect(panFocus(frame, photo, look, 500, 0).focus_x).toBe(0.25);
    const zoomed = zoomAt(frame, photo, look, 2, { x: 50, y: 50 });
    expect(zoomed).toEqual({ focus_x: 0.5, focus_y: 0.5, zoom: 2 });
    const corner = zoomAt(frame, photo, look, 2, { x: 0, y: 0 });
    expect(corner.focus_x).toBeLessThan(0.5);
    expect(zoomAt(frame, photo, look, 20, { x: 0, y: 0 }).zoom).toBe(8);
  });

  it("finds frames printed under 150 dpi", () => {
    const frame = {
      id: "f1",
      kind: "photo" as const,
      x: 0,
      y: 0,
      w: 254,
      h: 254,
      photo_id: PHOTO,
      fit: "fill" as const,
      focus_x: 0.5,
      focus_y: 0.5,
      zoom: 1,
      radius: 0,
    };
    expect(effectiveDpi(frame, photoInfo(1000, 1000))).toBe(100);
    expect(effectiveDpi(frame, photoInfo(null, null))).toBeNull();
    expect(lowResolutionItems(book([page("p", [frame])]), { [PHOTO]: photoInfo(1000, 1000) })).toEqual([
      { pageId: "p", itemId: "f1", dpi: 100 },
    ]);
    expect(lowResolutionItems(book([page("p", [frame])]), { [PHOTO]: photoInfo(4000, 4000) })).toEqual([]);
  });
});

describe("layouts", () => {
  const sizes = [
    { w: 297, h: 210 },
    { w: 210, h: 297 },
    { w: 210, h: 210 },
  ];

  it("fills the page inside the margin with the gap for 1 to 6 photos", () => {
    for (const size of sizes) {
      for (let count = 1; count <= 6; count++) {
        const layouts = layoutsFor(count, size, 12, 4);
        expect(layouts.length).toBeGreaterThanOrEqual(3);
        for (const layout of layouts) {
          expect(layout.frames).toHaveLength(count);
          if (layout.id === "full-bleed") {
            expect(layout.frames[0]).toEqual({ x: 0, y: -3, w: size.w + 3, h: size.h + 6 });
            expect(layoutsFor(count, size, 12, 4, "left")[0]?.frames[0]).toEqual({
              x: -3,
              y: -3,
              w: size.w + 3,
              h: size.h + 6,
            });
            continue;
          }
          const right = Math.max(...layout.frames.map(frame => frame.x + frame.w));
          const top = Math.min(...layout.frames.map(frame => frame.y));
          expect(Math.min(...layout.frames.map(frame => frame.x))).toBeCloseTo(12, 1);
          expect(right).toBeCloseTo(size.w - 12, 1);
          expect(top).toBeCloseTo(12, 1);
          for (const frame of layout.frames) expect(Math.min(frame.w, frame.h)).toBeGreaterThan(20);
        }
      }
    }
  });

  it("never lets a frame of any layout cross the fold", () => {
    for (const size of sizes) {
      for (const margin of [0, 12]) {
        for (let count = 1; count <= 6; count++) {
          for (const frame of layoutsFor(count, size, margin, 4, "left").flatMap(layout => layout.frames)) {
            expect(frame.x + frame.w).toBeLessThanOrEqual(size.w);
          }
          for (const frame of layoutsFor(count, size, margin, 4, "right").flatMap(layout => layout.frames)) {
            expect(frame.x).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });

  it("picks the layout that crops the photos least", () => {
    const page = { w: 297, h: 210 };
    expect(bestLayout([0.66, 0.66], page, 12, 4)?.id).toBe("side-by-side");
    expect(bestLayout([3, 3], page, 12, 4)?.id).toBe("stacked");
    expect(bestLayout([1.4], page, 12, 4, ["full-bleed"])?.id).toBe("margin");
  });

  it("re-places frames, keeps photos and text, and cycles layouts", () => {
    const text = {
      id: "t1",
      kind: "text" as const,
      x: 1,
      y: 1,
      w: 50,
      h: 10,
      text: "Hi",
      font: "sans" as const,
      size: 12,
      colour: "#000000",
      align: "left" as const,
      bold: false,
      italic: false,
    };
    const frame = (id: string, photo: string | null) => ({
      id,
      kind: "photo" as const,
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      photo_id: photo,
      fit: "fill" as const,
      focus_x: 0.5,
      focus_y: 0.5,
      zoom: 1,
      radius: 0,
    });
    const doc = book([page("p", [frame("a", PHOTO), text, frame("b", null), frame("c", null)])]);
    const two = must(layoutsFor(2, { w: 297, h: 210 }, 12, 4)[0]);
    const applied = applyLayout(doc, "p", two);
    expect(must(applied.pages[0]).items.map(item => item.id)).toEqual(["a", "t1", "c"]);
    expect(PhotoBookDocument.parse(applied)).toEqual(applied);
    expect(applyLayout(applied, "p", two)).toBe(applied);
    expect(layoutOfPage(applied, "p")?.id).toBe("side-by-side");
    const cycled = nextLayout(applied, "p");
    expect(layoutOfPage(cycled, "p")?.id).toBe("stacked");
    const four = must(layoutsFor(4, { w: 297, h: 210 }, 12, 4)[0]);
    expect(must(applyLayout(applied, "p", four).pages[0]).items).toHaveLength(5);
  });
});

describe("snapBox", () => {
  const options = {
    others: [{ x: 100, y: 100, w: 50, h: 50 }],
    page: { w: 297, h: 210 },
    margin: 12,
    spreadWidth: 594,
    tolerance: 2,
  };

  it("snaps a moved box to margins, the fold and other items, and names the guides", () => {
    const snapped = snapBox({ x: 13, y: 49, w: 40, h: 50 }, options);
    expect(snapped.box).toEqual({ x: 12, y: 50, w: 40, h: 50 });
    expect(snapped.guides.map(guide => [guide.axis, guide.at])).toEqual([
      ["x", 12],
      ["y", 100],
    ]);
    expect(snapBox({ x: 278, y: 30, w: 20, h: 20 }, options).box.x).toBe(277);
    expect(snapBox({ x: 40, y: 40, w: 20, h: 20 }, options).guides).toEqual([]);
  });

  it("moves only the dragged edges when resizing", () => {
    const snapped = snapBox({ x: 20, y: 20, w: 79, h: 40 }, { ...options, edges: { right: true } });
    expect(snapped.box).toEqual({ x: 20, y: 20, w: 80, h: 40 });
    const left = snapBox({ x: 13, y: 20, w: 50, h: 40 }, { ...options, edges: { left: true } });
    expect(left.box).toEqual({ x: 12, y: 20, w: 51, h: 40 });
  });
});
