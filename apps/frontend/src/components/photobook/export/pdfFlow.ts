import type { PhotoBookDocument } from "@librephotos/api-client";
import { z } from "zod";
import { spreadPages, spreadsOf } from "../layout/spreads";
import { fileNameOf, type ExportOptions, type ExportResult } from "../pdf/export";

export const PdfChoices = z.object({
  dpi: z.union([z.literal(150), z.literal(300)]).catch(300),
  pages: z.enum(["all", "spread"]).catch("all"),
  bleed: z.boolean().catch(false),
  marks: z.boolean().catch(false),
});
export type PdfChoices = z.infer<typeof PdfChoices>;

export const StoredPdfChoices = PdfChoices.omit({ pages: true });
export type StoredPdfChoices = z.infer<typeof StoredPdfChoices>;

export const DEFAULT_PDF_CHOICES: StoredPdfChoices = { dpi: 300, bleed: false, marks: false };

export type PdfSource = Readonly<{ document: PhotoBookDocument; title: string; options: ExportOptions }>;

export function spreadRange(document: PhotoBookDocument, spread: number): readonly [number, number] | null {
  const found = spreadsOf(document)[spread];
  if (found === undefined) return null;
  const indexes = spreadPages(found).map(({ page }) => document.pages.findIndex(other => other.id === page.id));
  const valid = indexes.filter(index => index >= 0);
  if (valid.length === 0) return null;
  return [Math.min(...valid), Math.max(...valid)];
}

export function exportOptionsOf(choices: PdfChoices, document: PhotoBookDocument, spread: number): ExportOptions {
  const range = choices.pages === "spread" ? spreadRange(document, spread) : null;
  return {
    dpi: choices.dpi,
    bleed: choices.bleed,
    marks: choices.bleed && choices.marks,
    ...(range === null ? {} : { pages: range }),
  };
}

export type PdfRun =
  | Readonly<{ state: "idle" }>
  | Readonly<{ state: "running"; done: number; total: number }>
  | Readonly<{ state: "done"; fileName: string; blob: Blob; skipped: number; capped: number; source: PdfSource }>
  | Readonly<{ state: "failed" }>
  | Readonly<{ state: "cancelled" }>;

export type PdfEvent =
  | Readonly<{ kind: "start"; total: number }>
  | Readonly<{ kind: "progress"; done: number; total: number }>
  | Readonly<{ kind: "finish"; fileName: string; result: ExportResult; source: PdfSource }>
  | Readonly<{ kind: "fail" }>
  | Readonly<{ kind: "cancel" }>
  | Readonly<{ kind: "reset" }>;

export const IDLE: PdfRun = { state: "idle" };

export function pdfStep(run: PdfRun, event: PdfEvent): PdfRun {
  switch (event.kind) {
    case "start":
      return { state: "running", done: 0, total: event.total };
    case "progress":
      return run.state === "running" ? { state: "running", done: event.done, total: event.total } : run;
    case "finish":
      return run.state === "running"
        ? {
            state: "done",
            fileName: event.fileName,
            blob: event.result.blob,
            skipped: event.result.skipped,
            capped: event.result.capped,
            source: event.source,
          }
        : run;
    case "fail":
      return run.state === "running" ? { state: "failed" } : run;
    case "cancel":
      return run.state === "running" ? { state: "cancelled" } : run;
    case "reset":
      return IDLE;
  }
}

const sameOptions = (a: ExportOptions, b: ExportOptions) =>
  a.dpi === b.dpi &&
  a.bleed === b.bleed &&
  a.marks === b.marks &&
  a.pages?.[0] === b.pages?.[0] &&
  a.pages?.[1] === b.pages?.[1];

export function shownRun(run: PdfRun, current: PdfSource): PdfRun {
  if (run.state !== "done") return run;
  const { source } = run;
  const same =
    source.document === current.document &&
    source.title === current.title &&
    sameOptions(source.options, current.options);
  return same ? run : IDLE;
}

export const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

export function pageCountOf(document: PhotoBookDocument, options: ExportOptions): number {
  if (options.pages === undefined) return document.pages.length;
  return options.pages[1] - options.pages[0] + 1;
}

export type PdfPart = Readonly<{ from: number; to: number }> | null;

export const pdfPartOf = (options: ExportOptions): PdfPart =>
  options.pages === undefined ? null : { from: options.pages[0], to: options.pages[1] };

export type PartWords = Readonly<{
  cover: (title: string) => string;
  page: (title: string, page: number) => string;
  pages: (title: string, from: number, to: number) => string;
}>;

export function pdfFileName(title: string, part: PdfPart, words: PartWords): string {
  const whole = fileNameOf(title);
  if (part === null) return whole;
  const name = whole.slice(0, -".pdf".length);
  if (part.to === 0) return withPart(name, title => words.cover(title));
  if (part.from === part.to) return withPart(name, title => words.page(title, part.from));
  return withPart(name, title => words.pages(title, part.from, part.to));
}

const NAME_MAX = 120;

function withPart(name: string, words: (title: string) => string): string {
  const room = Math.max(1, NAME_MAX - words("").length);
  const cut = name.length > room ? name.slice(0, room).replace(/[. ]+$/, "") : name;
  return fileNameOf(words(cut));
}
