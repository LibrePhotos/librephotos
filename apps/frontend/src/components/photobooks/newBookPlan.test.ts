import { PhotoBookDocument, PigPhoto } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { fillPhotos, placeOf, planBook } from "./newBookPlan";

const photo = (index: number, patch: Partial<PigPhoto> = {}): PigPhoto =>
  PigPhoto.parse({
    id: `4f1c2d3e-0000-4000-8000-${String(index).padStart(12, "0")}`,
    image_hash: `h${index}`,
    aspectRatio: index % 3 === 0 ? 0.75 : 1.5,
    date: `2026-07-${String((index % 28) + 1).padStart(2, "0")}T10:00:00Z`,
    location: "Bryggen, Bergen, Vestland, Norway",
    ...patch,
  });

const photos = (count: number) => Array.from({ length: count }, (_, index) => photo(index + 1));
const texts = (document: PhotoBookDocument) =>
  document.pages.flatMap(page => page.items.flatMap(item => (item.kind === "text" ? [item.text] : [])));

describe("planBook", () => {
  it("makes a document the server's schema accepts, in the chosen size", () => {
    const { document, placed, skipped } = planBook(photos(30), {
      size: "a4-portrait",
      density: "balanced",
      title: "Summer at sea",
      captions: true,
    });
    expect(PhotoBookDocument.parse(document)).toEqual(document);
    expect(document.size).toBe("a4-portrait");
    expect(placed).toBe(30);
    expect(skipped).toBe(0);
    expect(texts(document)).toContain("Summer at sea");
  });

  it("writes captions with the place only when captions are on", () => {
    const on = planBook(photos(12), { size: "square-21", density: "dense", title: "T", captions: true });
    const off = planBook(photos(12), { size: "square-21", density: "dense", title: "T", captions: false });
    expect(texts(on.document).some(text => text.includes("Bryggen, Bergen"))).toBe(true);
    expect(texts(off.document).some(text => text.includes("Bryggen"))).toBe(false);
  });

  it("needs fewer pages for denser choices", () => {
    const pages = (density: "airy" | "balanced" | "dense") =>
      planBook(photos(60), { size: "square-30", density, title: "T", captions: false }).document.pages.length;
    expect(pages("airy")).toBeGreaterThan(pages("balanced"));
    expect(pages("balanced")).toBeGreaterThan(pages("dense"));
  });

  it("counts the photos that do not fit in 200 pages", () => {
    const { document, skipped } = planBook(photos(500), {
      size: "square-21",
      density: "airy",
      title: "T",
      captions: false,
    });
    expect(document.pages.length).toBeLessThanOrEqual(200);
    expect(skipped).toBeGreaterThan(0);
  });

  it("makes a cover-only book from no photos", () => {
    const { document } = planBook([], { size: "a4-landscape", density: "balanced", title: "Empty", captions: true });
    expect(document.pages).toHaveLength(1);
    expect(PhotoBookDocument.parse(document)).toEqual(document);
  });
});

describe("fillPhotos and placeOf", () => {
  it("passes the date and leaves a bad aspect ratio to the layout", () => {
    expect(fillPhotos([photo(1, { aspectRatio: 0 })])[0]).toEqual({
      id: photo(1).id,
      aspectRatio: null,
      takenAt: "2026-07-02T10:00:00Z",
    });
  });

  it("keeps the first two parts of a place", () => {
    expect(placeOf("Bryggen, Bergen, Vestland, Norway")).toBe("Bryggen, Bergen");
    expect(placeOf(undefined)).toBe("");
  });
});
