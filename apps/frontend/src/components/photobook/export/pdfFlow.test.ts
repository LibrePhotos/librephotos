import type { PhotoBookDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { emptyDocument } from "../document/pages";
import {
  DEFAULT_PDF_CHOICES,
  exportOptionsOf,
  IDLE,
  pageCountOf,
  pdfFileName,
  pdfPartOf,
  pdfStep,
  shownRun,
  spreadRange,
  StoredPdfChoices,
} from "./pdfFlow";

const book = (pages: number): PhotoBookDocument => ({
  ...emptyDocument("square-21"),
  pages: Array.from({ length: pages }, (_, index) => ({ id: `p${index + 1}`, background: "#ffffff", items: [] })),
});

describe("stored choices", () => {
  it("salvages what it can from a stored value and never keeps the part choice", () => {
    expect(StoredPdfChoices.parse({ dpi: 150, pages: "spread", bleed: true, marks: "yes" })).toEqual({
      dpi: 150,
      bleed: true,
      marks: false,
    });
    expect(StoredPdfChoices.parse({})).toEqual(DEFAULT_PDF_CHOICES);
  });
});

describe("page range", () => {
  it("is the cover alone, a pair, or a last page alone", () => {
    const document = book(6);
    expect(spreadRange(document, 0)).toEqual([0, 0]);
    expect(spreadRange(document, 1)).toEqual([1, 2]);
    expect(spreadRange(document, 3)).toEqual([5, 5]);
    expect(spreadRange(document, 9)).toBeNull();
  });

  it("asks for crop marks only with bleed and for pages only with This spread", () => {
    const document = book(5);
    expect(exportOptionsOf({ dpi: 300, pages: "all", bleed: false, marks: true }, document, 2)).toEqual({
      dpi: 300,
      bleed: false,
      marks: false,
    });
    expect(exportOptionsOf({ dpi: 150, pages: "spread", bleed: true, marks: true }, document, 2)).toEqual({
      dpi: 150,
      bleed: true,
      marks: true,
      pages: [3, 4],
    });
  });
});

describe("run", () => {
  const result = { blob: new Blob(["%PDF"]), skipped: 1, capped: 0 };
  const document = book(4);
  const source = { document, title: "Summer", options: { dpi: 300, bleed: false, marks: false } } as const;

  it("goes from running to done with the result", () => {
    const running = pdfStep(IDLE, { kind: "start", total: 24 });
    const moved = pdfStep(running, { kind: "progress", done: 14, total: 24 });
    expect(moved).toEqual({ state: "running", done: 14, total: 24 });
    const done = pdfStep(moved, { kind: "finish", fileName: "Summer.pdf", result, source });
    expect(done).toMatchObject({ state: "done", fileName: "Summer.pdf", skipped: 1, capped: 0 });
  });

  it("says Cancelled on cancel, ignores late progress, and goes back to the options on reset", () => {
    const running = pdfStep(IDLE, { kind: "start", total: 3 });
    const cancelled = pdfStep(running, { kind: "cancel" });
    expect(cancelled).toEqual({ state: "cancelled" });
    expect(pdfStep(cancelled, { kind: "progress", done: 2, total: 3 })).toBe(cancelled);
    expect(pdfStep(cancelled, { kind: "finish", fileName: "x.pdf", result, source })).toBe(cancelled);
    expect(pdfStep(cancelled, { kind: "reset" })).toBe(IDLE);
  });

  it("shows Saved only while the book, its title and the choices are the ones saved", () => {
    const done = pdfStep(pdfStep(IDLE, { kind: "start", total: 4 }), {
      kind: "finish",
      fileName: "Summer.pdf",
      result,
      source,
    });
    expect(shownRun(done, { ...source })).toBe(done);
    expect(shownRun(done, { ...source, document: { ...document, margin: 20 } })).toBe(IDLE);
    expect(shownRun(done, { ...source, title: "Winter" })).toBe(IDLE);
    expect(shownRun(done, { ...source, options: { ...source.options, pages: [1, 2] } })).toBe(IDLE);
    expect(shownRun(done, { ...source, options: { ...source.options, dpi: 150 } })).toBe(IDLE);
    const failed = { state: "failed" } as const;
    expect(shownRun(failed, { ...source, title: "Winter" })).toBe(failed);
  });

  it("fails only a running export", () => {
    expect(pdfStep(pdfStep(IDLE, { kind: "start", total: 3 }), { kind: "fail" })).toEqual({ state: "failed" });
    expect(pdfStep(IDLE, { kind: "fail" })).toBe(IDLE);
  });
});

describe("part export", () => {
  const words = {
    cover: (title: string) => `${title}, cover`,
    page: (title: string, page: number) => `${title}, page ${page}`,
    pages: (title: string, from: number, to: number) => `${title}, pages ${from}-${to}`,
  };
  const spread = { dpi: 300, pages: "spread", bleed: false, marks: false } as const;

  it("counts and names the pages of This spread", () => {
    const document = book(6);
    const options = exportOptionsOf(spread, document, 2);
    expect(pageCountOf(document, options)).toBe(2);
    expect(pdfFileName("Summer: Lisbon", pdfPartOf(options), words)).toBe("Summer Lisbon, pages 3-4.pdf");
  });

  it("names the cover and a last page alone, and keeps the whole book's name", () => {
    const document = book(6);
    const cover = exportOptionsOf(spread, document, 0);
    expect(pageCountOf(document, cover)).toBe(1);
    expect(pdfFileName("Summer", pdfPartOf(cover), words)).toBe("Summer, cover.pdf");
    expect(pdfFileName("Summer", pdfPartOf(exportOptionsOf(spread, document, 3)), words)).toBe("Summer, page 5.pdf");
    const all = exportOptionsOf({ ...spread, pages: "all" }, document, 2);
    expect(pageCountOf(document, all)).toBe(6);
    expect(pdfFileName("Summer", pdfPartOf(all), words)).toBe("Summer.pdf");
    expect(pdfFileName("", pdfPartOf(cover), words)).toBe("photo-book, cover.pdf");
  });

  it("keeps the part words in the name of a very long title", () => {
    const document = book(6);
    const title =
      "A summer in Lisbon with Mara and the whole family, the beaches, the trams and the long evenings by the river Tagus";
    const options = exportOptionsOf(spread, document, 2);
    const name = pdfFileName(title, pdfPartOf(options), words);
    expect(name.endsWith(", pages 3-4.pdf")).toBe(true);
    expect(name.length).toBeLessThanOrEqual(124);
    expect(name).not.toBe(pdfFileName(title, null, words));
    expect(pdfFileName("Trip: Porto / Faro?", pdfPartOf(options), words)).toBe("Trip Porto Faro, pages 3-4.pdf");
  });
});
