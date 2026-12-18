import type { PhotoBookDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { emptyDocument } from "../document/pages";
import { DEFAULT_PDF_CHOICES, exportOptionsOf, IDLE, PdfChoices, pdfStep, spreadRange } from "./pdfFlow";

const book = (pages: number): PhotoBookDocument => ({
  ...emptyDocument("square-21"),
  pages: Array.from({ length: pages }, (_, index) => ({ id: `p${index + 1}`, background: "#ffffff", items: [] })),
});

describe("stored choices", () => {
  it("salvages what it can from a stored value", () => {
    expect(PdfChoices.parse({ dpi: 150, pages: "spread", bleed: true, marks: "yes" })).toEqual({
      dpi: 150,
      pages: "spread",
      bleed: true,
      marks: false,
    });
    expect(PdfChoices.parse({})).toEqual(DEFAULT_PDF_CHOICES);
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

  it("goes from running to done with the result", () => {
    const running = pdfStep(IDLE, { kind: "start", total: 24 });
    const moved = pdfStep(running, { kind: "progress", done: 14, total: 24 });
    expect(moved).toEqual({ state: "running", done: 14, total: 24 });
    const done = pdfStep(moved, { kind: "finish", fileName: "Summer.pdf", result });
    expect(done).toMatchObject({ state: "done", fileName: "Summer.pdf", skipped: 1, capped: 0 });
  });

  it("goes back to the options on cancel and ignores late progress", () => {
    const running = pdfStep(IDLE, { kind: "start", total: 3 });
    const cancelled = pdfStep(running, { kind: "cancel" });
    expect(cancelled).toBe(IDLE);
    expect(pdfStep(cancelled, { kind: "progress", done: 2, total: 3 })).toBe(IDLE);
    expect(pdfStep(cancelled, { kind: "finish", fileName: "x.pdf", result })).toBe(IDLE);
  });

  it("fails only a running export", () => {
    expect(pdfStep(pdfStep(IDLE, { kind: "start", total: 3 }), { kind: "fail" })).toEqual({ state: "failed" });
    expect(pdfStep(IDLE, { kind: "fail" })).toBe(IDLE);
  });
});
