import type { PhotoBookDocument, PhotoBookItem } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { pageBoxes, pageContent, roundedPath } from "./content";
import { exportBook, fileNameOf } from "./export";
import { pageDrawing } from "./page";
import { targetSize } from "./pictures";
import { contrastColour, textPlanes } from "./textImage";
import { createPdfWriter, deflate, pdfText } from "./writer";

const PHOTO = "4f1c2d3e-0000-4000-8000-000000000001";
const identity = async (bytes: Uint8Array<ArrayBuffer>) => bytes;

const frame = (id: string, x: number, w: number, radius = 0): PhotoBookItem => ({
  id,
  kind: "photo",
  x,
  y: 10,
  w,
  h: 100,
  photo_id: PHOTO,
  fit: "fill",
  focus_x: 0.5,
  focus_y: 0.5,
  zoom: 1,
  radius,
});

const book = (items: PhotoBookItem[][]): PhotoBookDocument => ({
  version: 1,
  size: "a4-landscape",
  margin: 12,
  gap: 4,
  pages: items.map((pageItems, index) => ({ id: `p${index}`, background: "#ff8000", items: pageItems })),
});

const photos = {
  [PHOTO]: {
    image_hash: "h",
    thumbnail_version: 1,
    width: 4000,
    height: 2000,
    taken_at: null,
    place: null,
    caption: null,
    available: true,
    focus: null,
  },
};

async function text(blob: Blob): Promise<string> {
  return new TextDecoder("latin1").decode(await blob.arrayBuffer());
}

describe("the PDF writer", () => {
  it("writes a header, objects, an exact cross-reference table and the boxes", async () => {
    const writer = createPdfWriter(identity);
    const image = writer.jpeg(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])]), 2, 1);
    await writer.page({
      media: [0, 0, 100, 200],
      trim: [10, 10, 90, 190],
      bleed: [0, 0, 100, 200],
      content: "q Q",
      images: new Map([["Im1", image]]),
    });
    const pdf = await text(writer.finish({ title: "Sommer ☀" }));
    expect(pdf.startsWith("%PDF-1.7\n%")).toBe(true);
    expect(pdf).toContain("/MediaBox [0 0 100 200] /TrimBox [10 10 90 190] /BleedBox [0 0 100 200]");
    expect(pdf).toContain(`/XObject << /Im1 ${image} 0 R >>`);
    expect(pdf).toContain("/Kids [5 0 R] /Count 1");
    expect(pdf).toContain(`/Title ${pdfText("Sommer ☀")}`);
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)?.[1]);
    expect(pdf.slice(start).startsWith("xref\n0 7\n")).toBe(true);
    const offsets = pdf
      .slice(start)
      .split("\n")
      .slice(3, 9)
      .map(line => Number(line.slice(0, 10)));
    offsets.forEach((offset, index) => expect(pdf.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true));
    expect(pdf).toContain("<< /Size 7 /Root 1 0 R /Info 6 0 R >>");
  });

  it("writes a soft-masked picture and compresses with zlib", async () => {
    const writer = createPdfWriter(identity);
    const id = await writer.maskedImage(new Uint8Array(6), new Uint8Array(2), 2, 1);
    const pdf = await text(writer.finish({ title: "" }));
    expect(pdf).toContain(`/SMask ${id - 1} 0 R`);
    const packed = await deflate(new TextEncoder().encode("hello hello hello"));
    expect(packed[0]).toBe(0x78);
  });

  it("encodes a title as UTF-16", () => {
    expect(pdfText("A€")).toBe("<FEFF004120AC>");
  });
});

describe("a PDF page", () => {
  it("draws its own items and the facing page's, cut at its edge", () => {
    const document = book([[], [frame("left", 250, 100)], [frame("right", 20, 50)]]);
    const left = pageDrawing(document, 1, photos, { bleed: true, marks: false });
    const right = pageDrawing(document, 2, photos, { bleed: true, marks: false });
    expect(left?.ops.map(op => (op.kind === "photo" ? op.itemId : ""))).toEqual(["left"]);
    expect(right?.ops.map(op => (op.kind === "photo" ? op.itemId : ""))).toEqual(["left", "right"]);
    const spanning = right?.ops[0];
    expect(spanning?.kind === "photo" && spanning.frame.x).toBe(250 - 297);
    expect(spanning?.kind === "photo" && spanning.draw).toEqual({ x: -3, y: 10, w: 56, h: 100 });
    const own = left?.ops[0];
    expect(own?.kind === "photo" && own.draw).toEqual({ x: 250, y: 10, w: 50, h: 100 });
    expect(own?.kind === "photo" && own.source.w).toBeCloseTo(1000);
  });

  it("keeps a full-bleed frame that ends at the fold out of the facing page's bleed", () => {
    const document = book([[], [frame("left", -3, 300)], [frame("right", 0, 300)]]);
    const left = pageDrawing(document, 1, photos, { bleed: true, marks: false });
    const right = pageDrawing(document, 2, photos, { bleed: true, marks: false });
    expect(left?.ops.map(op => (op.kind === "photo" ? op.itemId : ""))).toEqual(["left"]);
    expect(right?.ops.map(op => (op.kind === "photo" ? op.itemId : ""))).toEqual(["right"]);
  });

  it("keeps a frame that ends on the fold of a US Letter page out of the facing page", () => {
    const document = { ...book([[], [frame("left", 0.04, 279.36)], []]), size: "letter-landscape" as const };
    const right = pageDrawing(document, 2, photos, { bleed: true, marks: false });
    expect(right?.ops).toEqual([]);
  });

  it("sets the boxes for bleed and crop marks", () => {
    const document = book([[]]);
    const plain = pageDrawing(document, 0, photos, { bleed: false, marks: false });
    const marked = pageDrawing(document, 0, photos, { bleed: true, marks: true });
    if (plain === null || marked === null) throw new Error("no page");
    const k = 72 / 25.4;
    expect(pageBoxes(plain).media.map(Math.round)).toEqual([0, 0, 842, 595]);
    const boxes = pageBoxes(marked);
    expect(boxes.trim[0]).toBeCloseTo(10 * k);
    expect(boxes.bleed[0]).toBeCloseTo(7 * k);
    expect(boxes.media[2]).toBeCloseTo(317 * k);
    expect(marked.marks).toHaveLength(8);
    const content = pageContent(marked, [{ name: "Im1", box: { x: 0, y: 0, w: 10, h: 10 }, frame: null, radius: 0 }]);
    expect(content).toContain("1 0.502 0 rg");
    expect(content).toContain("10 0 0 -10 0 10 cm\n/Im1 Do");
    expect(content).toContain("0 0 0 RG");
  });

  it("rounds corners with curves and keeps them inside the frame", () => {
    expect(roundedPath({ x: 0, y: 0, w: 10, h: 10 }, 0)).toBe("0 0 10 10 re");
    const path = roundedPath({ x: 0, y: 0, w: 10, h: 4 }, 50);
    expect(path.split(" c\n")).toHaveLength(5);
    expect(path).toContain("8 0 l");
  });
});

describe("export helpers", () => {
  it("keeps pictures at the chosen dpi, never above the source or 16 MP", () => {
    const draw = { x: 0, y: 0, w: 254, h: 254 };
    expect(targetSize({ x: 0, y: 0, w: 6000, h: 6000 }, draw, 300)).toEqual({
      width: 3000,
      height: 3000,
      capped: false,
    });
    expect(targetSize({ x: 0, y: 0, w: 1000, h: 1000 }, draw, 300)).toEqual({
      width: 1000,
      height: 1000,
      capped: false,
    });
    expect(targetSize({ x: 0, y: 0, w: 9000, h: 9000 }, draw, 300, 4_000_000)).toEqual({
      width: 2000,
      height: 2000,
      capped: true,
    });
  });

  it("prints text in its own colour and keeps the colours of emoji", () => {
    expect(contrastColour("#1a80ff")).toBe("#ff0000");
    const inked = new Uint8ClampedArray([26, 128, 255, 255, 0, 0, 0, 3, 250, 200, 40, 255, 0, 0, 0, 0]);
    const contrast = new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 3, 250, 200, 40, 255, 0, 0, 0, 0]);
    const { rgb, alpha } = textPlanes(inked, contrast, "#1a80ff");
    expect([...rgb]).toEqual([26, 128, 255, 26, 128, 255, 250, 200, 40, 0, 0, 0]);
    expect([...alpha]).toEqual([255, 3, 255, 0]);
    expect([...textPlanes(inked, null, "#1a80ff").rgb].slice(6, 9)).toEqual([26, 128, 255]);
  });

  it("lets the browser run between pages and stops at once when cancelled", async () => {
    const document = book([[], [], [], []]);
    const ticks: string[] = [];
    const controller = new AbortController();
    const run = exportBook({
      document,
      photos,
      title: "t",
      options: { dpi: 150, bleed: false, marks: false },
      loadPicture: () => Promise.reject(new Error("unused")),
      compress: identity,
      signal: controller.signal,
      onProgress: done => {
        ticks.push(`page ${done}`);
        if (done === 1) {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => {
            channel.port1.close();
            ticks.push("browser");
          };
          channel.port2.postMessage(null);
        }
        if (done === 2) controller.abort();
      },
    });
    await expect(run).rejects.toThrow("aborted");
    expect(ticks.slice(0, 3)).toEqual(["page 0", "page 1", "browser"]);
    expect(ticks).not.toContain("page 3");
  });

  it("names the file after the title", () => {
    expect(fileNameOf(' Summer: "Norway" / 2024. ')).toBe("Summer Norway 2024.pdf");
    expect(fileNameOf("   ")).toBe("photo-book.pdf");
  });
});
