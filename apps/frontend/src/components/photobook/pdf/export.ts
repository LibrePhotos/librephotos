import type { PhotoBookDocument, PhotoBookPhoto } from "@librephotos/api-client";
import { loadBookFonts } from "../text/fonts";
import { pageBoxes, pageContent, type Placed } from "./content";
import { pageDrawing, type PageDrawing, type PhotoOp } from "./page";
import { framePicture, pictureCache, targetSize, type PictureCache, type PictureLoader } from "./pictures";
import { textImage } from "./textImage";
import { createPdfWriter, type Compress, type PdfWriter } from "./writer";

export type ExportOptions = Readonly<{
  dpi: 300 | 150;
  bleed: boolean;
  marks: boolean;
  pages?: readonly [number, number];
}>;

export type ExportInput = Readonly<{
  document: PhotoBookDocument;
  photos: Readonly<Record<string, PhotoBookPhoto>>;
  title: string;
  options: ExportOptions;
  loadPicture: PictureLoader;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  compress?: Compress;
}>;

export type ExportResult = Readonly<{ blob: Blob; skipped: number; capped: number }>;

const abortError = () => new DOMException("aborted", "AbortError");

function checkAbort(signal: AbortSignal): void {
  if (signal.aborted) throw abortError();
}

function yieldToBrowser(): Promise<void> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

function pageRange(document: PhotoBookDocument, pages: ExportOptions["pages"]): readonly [number, number] {
  const last = document.pages.length - 1;
  if (pages === undefined) return [0, last];
  const from = Math.max(0, Math.min(last, Math.round(pages[0])));
  const to = Math.max(from, Math.min(last, Math.round(pages[1])));
  return [from, to];
}

type Tally = { skipped: Set<string>; capped: number };

async function placePhoto(
  op: PhotoOp,
  name: string,
  input: ExportInput,
  writer: PdfWriter,
  cache: PictureCache,
  tally: Tally
): Promise<Readonly<{ placed: Placed | null; id: number | null }>> {
  const photo = input.photos[op.photoId];
  if (photo === undefined || !photo.available) {
    tally.skipped.add(op.itemId);
    return { placed: null, id: null };
  }
  const bitmap = await cache.bitmap(op.photoId);
  try {
    if (bitmap === null) {
      tally.skipped.add(op.itemId);
      return { placed: null, id: null };
    }
    const target = targetSize(op.source, op.draw, input.options.dpi);
    if (target.capped) tally.capped += 1;
    const jpeg = await framePicture(bitmap, op.source, op.pixels, target);
    const id = writer.jpeg(jpeg, target.width, target.height);
    return { placed: { name, box: op.draw, frame: op.frame, radius: op.radius }, id };
  } finally {
    bitmap?.close();
    cache.done(op.photoId);
  }
}

async function writePage(
  drawing: PageDrawing,
  input: ExportInput,
  writer: PdfWriter,
  cache: PictureCache,
  tally: Tally,
  signal: AbortSignal
): Promise<void> {
  const placed: Placed[] = [];
  const images = new Map<string, number>();
  for (const [index, op] of drawing.ops.entries()) {
    checkAbort(signal);
    const name = `Im${index + 1}`;
    if (op.kind === "photo") {
      const result = await placePhoto(op, name, input, writer, cache, tally);
      if (result.placed !== null && result.id !== null) {
        placed.push(result.placed);
        images.set(name, result.id);
      }
      continue;
    }
    await yieldToBrowser();
    checkAbort(signal);
    const image = textImage(op.item, op.box);
    if (image === null) continue;
    images.set(name, await writer.maskedImage(image.rgb, image.alpha, image.width, image.height));
    placed.push({ name, box: image.box, frame: null, radius: 0 });
  }
  await writer.page({ ...pageBoxes(drawing), content: pageContent(drawing, placed), images });
}

export async function exportBook(input: ExportInput): Promise<ExportResult> {
  const signal = input.signal ?? new AbortController().signal;
  const { document } = input;
  const [from, to] = pageRange(document, input.options.pages);
  const drawings: PageDrawing[] = [];
  for (let index = from; index <= to; index++) {
    const drawing = pageDrawing(document, index, input.photos, input.options);
    if (drawing !== null) drawings.push(drawing);
  }
  const uses = new Map<string, number>();
  for (const drawing of drawings) {
    for (const op of drawing.ops) if (op.kind === "photo") uses.set(op.photoId, (uses.get(op.photoId) ?? 0) + 1);
  }
  await loadBookFonts(document.pages.flatMap(page => page.items.flatMap(item => (item.kind === "text" ? [item] : []))));
  checkAbort(signal);
  const writer = createPdfWriter(input.compress);
  const cache = pictureCache(input.loadPicture, uses, signal);
  const tally: Tally = { skipped: new Set(), capped: 0 };
  input.onProgress?.(0, drawings.length);
  for (const [index, drawing] of drawings.entries()) {
    await writePage(drawing, input, writer, cache, tally, signal);
    input.onProgress?.(index + 1, drawings.length);
    await yieldToBrowser();
    checkAbort(signal);
  }
  checkAbort(signal);
  return { blob: writer.finish({ title: input.title }), skipped: tally.skipped.size, capped: tally.capped };
}

const UNSAFE = /[\\/:*?"<>|\p{Cc}]+/gu;

export function fileNameOf(title: string): string {
  const name = title
    .replace(UNSAFE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120)
    .replace(/[. ]+$/, "");
  return `${name.length > 0 ? name : "photo-book"}.pdf`;
}
