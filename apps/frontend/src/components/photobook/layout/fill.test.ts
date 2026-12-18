import { PhotoBookDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { fitTitle } from "../document/textFit";
import { layoutText } from "../text/layout";
import { fillBook, type FillOptions, type FillPhoto } from "./fill";
import { layoutOfPage } from "./layouts";
import { pageSizeOf } from "./sizes";

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("missing");
  return value;
}

function photos(count: number): FillPhoto[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `4f1c2d3e-0000-4000-8000-${String(index).padStart(12, "0")}`,
    aspectRatio: index % 3 === 0 ? 0.75 : 1.5,
    takenAt:
      index % 7 === 6
        ? null
        : `2024-${String(1 + (index % 12)).padStart(2, "0")}-${String(1 + (index % 28)).padStart(2, "0")}T10:00:00Z`,
  }));
}

const options: FillOptions = {
  size: "a4-landscape",
  margin: 12,
  gap: 4,
  density: "balanced",
  captions: "none",
  title: "Summer",
};

describe("fillBook", () => {
  it("makes a valid book with a cover and every photo once", () => {
    const input = photos(12);
    const { document, placed, skipped } = fillBook(input, options);
    expect(PhotoBookDocument.parse(document)).toEqual(document);
    expect(placed).toBe(12);
    expect(skipped).toBe(0);
    const cover = document.pages[0];
    expect(cover?.items.map(item => item.kind)).toEqual(["photo", "text"]);
    expect(cover?.items[0]).toMatchObject({ x: 0, y: -3, w: 300 });
    const used = document.pages.flatMap(page =>
      page.items.flatMap(item => (item.kind === "photo" ? [item.photo_id] : []))
    );
    expect(new Set(used).size).toBe(12);
    expect(document.pages.at(-1)?.items).toEqual([
      expect.objectContaining({ kind: "photo" }),
      expect.objectContaining({ kind: "text", text: "2024" }),
    ]);
    for (const page of document.pages.slice(1)) expect(layoutOfPage(document, page.id)).not.toBeNull();
  });

  it("is deterministic and keeps the date order", () => {
    const input = photos(60);
    expect(fillBook(input, options)).toEqual(fillBook([...input], options));
    const { document } = fillBook(input, options);
    const order = document.pages
      .slice(1)
      .flatMap(page => page.items.flatMap(item => (item.kind === "photo" ? [item.photo_id] : [])));
    const dated = input
      .filter(photo => photo.takenAt !== null)
      .sort((a, b) => ((a.takenAt ?? "") < (b.takenAt ?? "") ? -1 : 1));
    const datedIds = dated.map(photo => photo.id).filter(id => order.some(used => used === id));
    expect(order.filter(id => datedIds.some(dated => dated === id))).toEqual(datedIds);
  });

  it("follows the density and adds captions under frames", () => {
    const input = photos(60);
    const count = (density: FillOptions["density"]) => fillBook(input, { ...options, density }).document.pages.length;
    expect(count("airy")).toBeGreaterThan(count("balanced"));
    expect(count("balanced")).toBeGreaterThan(count("dense"));
    const captioned = fillBook(input, {
      ...options,
      captions: "date-place",
      places: Object.fromEntries(input.map(photo => [photo.id, "Oslo"])),
    });
    expect(PhotoBookDocument.parse(captioned.document)).toEqual(captioned.document);
    const texts = captioned.document.pages
      .slice(1, -1)
      .flatMap(page => page.items.filter(item => item.kind === "text"));
    expect(texts.length).toBeGreaterThan(20);
    expect(texts.some(item => item.kind === "text" && item.text.endsWith("Oslo"))).toBe(true);
  });

  it("caps a huge album at 200 pages and says how many photos did not fit", () => {
    const result = fillBook(photos(500), options);
    expect(result.document.pages.length).toBeLessThanOrEqual(200);
    expect(result.placed + result.skipped).toBe(500);
    expect(PhotoBookDocument.parse(result.document)).toEqual(result.document);
    const dense = fillBook(photos(500), { ...options, density: "dense" });
    expect(dense.skipped).toBe(0);
    expect(new Blob([JSON.stringify(dense.document)]).size).toBeLessThan(512 * 1024);
  });

  it("ends on photos, never on a blank page, with an even page count when it can", () => {
    for (const count of [1, 2, 3, 7, 12, 60]) {
      for (const dated of [true, false]) {
        for (const density of ["airy", "balanced", "dense"] as const) {
          const input = photos(count).map(photo => (dated ? photo : { ...photo, takenAt: null }));
          const { document } = fillBook(input, { ...options, density });
          for (const page of document.pages.slice(1)) {
            expect(page.items.some(item => item.kind === "photo" && item.photo_id !== null)).toBe(true);
          }
          if (count > 1) expect(document.pages.length % 2).toBe(0);
          const last = must(document.pages.at(-1));
          const years = last.items.filter(item => item.kind === "text");
          const single = last.items.filter(item => item.kind === "photo").length === 1;
          if (dated && count > 1 && single) expect(years).toEqual([expect.objectContaining({ text: "2024" })]);
          if (!dated && count > 1) expect(years).toEqual([]);
        }
      }
    }
  });

  it("keeps every page but the last in the density's range", () => {
    const ranges = { airy: [1, 2], balanced: [2, 3], dense: [4, 6] } as const;
    const sizes = ["a4-landscape", "a4-portrait", "square-21", "square-30", "letter-landscape"] as const;
    for (const count of [7, 12, 16, 18, 60]) {
      for (const size of sizes) {
        for (const density of ["airy", "balanced", "dense"] as const) {
          const { document, placed } = fillBook(photos(count), { ...options, size, density });
          expect(placed).toBe(count);
          const counts = document.pages
            .slice(1, -1)
            .map(page => page.items.filter(item => item.kind === "photo").length);
          const [min, max] = ranges[density];
          for (const photosOnPage of counts) {
            expect(photosOnPage).toBeGreaterThanOrEqual(min);
            expect(photosOnPage).toBeLessThanOrEqual(max);
          }
        }
      }
    }
  });

  it("scales the cover title with the page and puts the face in the frame", () => {
    const square30 = fillBook(photos(3), { ...options, size: "square-30" }).document;
    const square21 = fillBook(photos(3), { ...options, size: "square-21" }).document;
    const titleOf = (document: PhotoBookDocument) => must(document.pages[0]).items.find(item => item.kind === "text");
    expect(titleOf(square30)).toMatchObject({ size: 60 });
    expect(titleOf(square21)).toMatchObject({ size: 42 });
    const faced = fillBook(
      photos(3).map(photo => ({ ...photo, focus: { x: 0.25, y: 0.2 } })),
      options
    ).document.pages.flatMap(page => page.items.filter(item => item.kind === "photo"));
    for (const frame of faced) expect(frame).toMatchObject({ focus_x: 0.25, focus_y: 0.2 });
    const plain = fillBook(photos(3), options).document.pages.flatMap(page =>
      page.items.filter(item => item.kind === "photo")
    );
    for (const frame of plain) expect(frame).toMatchObject({ focus_x: 0.5, focus_y: 0.38 });
  });

  it("grows a long cover title upwards and keeps it on the page in at most three lines", () => {
    const measure = (text: string, _look: unknown, px: number) => text.length * 0.55 * px;
    for (const size of ["square-21", "square-30", "a4-portrait"] as const) {
      for (const title of ["Summer", "A long summer by the sea with friends", "x ".repeat(100)]) {
        const plan = fillBook(photos(5), { ...options, size, title });
        const fitted = fitTitle(plan.document, must(plan.titleId ?? undefined), measure);
        const item = must(must(fitted.pages[0]).items.find(entry => entry.id === plan.titleId));
        const page = pageSizeOf(fitted);
        expect(item.y + item.h).toBeLessThanOrEqual(page.h - 12 + 0.01);
        expect(item.y).toBeGreaterThan(0);
        if (item.kind === "text") expect(layoutText(item, measure).lines.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it("makes a cover with only the title when there are no photos", () => {
    const { document } = fillBook([], options);
    expect(document.pages).toHaveLength(1);
    expect(document.pages[0]?.items).toEqual([expect.objectContaining({ kind: "text", text: "Summer" })]);
  });
});
