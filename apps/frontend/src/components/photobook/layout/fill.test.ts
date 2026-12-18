import { PhotoBookDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { fillBook, type FillOptions, type FillPhoto } from "./fill";
import { layoutOfPage } from "./layouts";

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
  it("makes a valid book with a cover, every photo once and a back page", () => {
    const input = photos(12);
    const { document, placed, skipped } = fillBook(input, options);
    expect(PhotoBookDocument.parse(document)).toEqual(document);
    expect(placed).toBe(12);
    expect(skipped).toBe(0);
    const cover = document.pages[0];
    expect(cover?.items.map(item => item.kind)).toEqual(["photo", "text"]);
    expect(cover?.items[0]).toMatchObject({ x: -3, y: -3 });
    const used = document.pages.flatMap(page =>
      page.items.flatMap(item => (item.kind === "photo" ? [item.photo_id] : []))
    );
    expect(new Set(used).size).toBe(12);
    expect(document.pages.at(-1)?.items).toEqual([expect.objectContaining({ kind: "text", text: "2024" })]);
    for (const page of document.pages.slice(1, -1)) expect(layoutOfPage(document, page.id)).not.toBeNull();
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

  it("makes a cover with only the title when there are no photos", () => {
    const { document } = fillBook([], options);
    expect(document.pages).toHaveLength(1);
    expect(document.pages[0]?.items).toEqual([expect.objectContaining({ kind: "text", text: "Summer" })]);
  });
});
