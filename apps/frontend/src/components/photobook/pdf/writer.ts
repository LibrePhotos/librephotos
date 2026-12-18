export type Bytes = Uint8Array<ArrayBuffer>;
export type Compress = (bytes: Bytes) => Promise<Bytes>;
export type PdfRect = readonly [number, number, number, number];

export async function deflate(bytes: Bytes): Promise<Bytes> {
  const source = new ReadableStream<BufferSource>({
    start: controller => {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  const stream = source.pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export type PdfPage = Readonly<{
  media: PdfRect;
  trim: PdfRect;
  bleed: PdfRect;
  content: string;
  images: ReadonlyMap<string, number>;
}>;

export type PdfWriter = Readonly<{
  jpeg: (bytes: Blob, width: number, height: number) => number;
  maskedImage: (rgb: Bytes, alpha: Bytes, width: number, height: number) => Promise<number>;
  page: (page: PdfPage) => Promise<number>;
  finish: (info: Readonly<{ title: string }>) => Blob;
  size: () => number;
}>;

const encoder = new TextEncoder();
const HEADER = new Uint8Array([...encoder.encode("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);

export const pdfNumber = (value: number) => {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? "0" : String(rounded);
};

const rect = (box: PdfRect) => `[${box.map(pdfNumber).join(" ")}]`;

export function pdfText(text: string): string {
  let hex = "FEFF";
  for (let index = 0; index < text.length; index++) hex += text.charCodeAt(index).toString(16).padStart(4, "0");
  return `<${hex.toUpperCase()}>`;
}

export function createPdfWriter(compress: Compress = deflate): PdfWriter {
  const parts: BlobPart[] = [HEADER];
  const offsets: number[] = [];
  const pageIds: number[] = [];
  let offset = HEADER.length;
  let count = 2;

  const allocate = () => ++count;
  const push = (part: Bytes | Blob) => {
    parts.push(part);
    offset += part instanceof Blob ? part.size : part.length;
  };
  const write = (text: string) => push(encoder.encode(text));
  const object = (id: number, body: string) => {
    offsets[id] = offset;
    write(`${id} 0 obj\n${body}\nendobj\n`);
  };
  const stream = (id: number, dictionary: string, data: Bytes | Blob) => {
    offsets[id] = offset;
    const length = data instanceof Blob ? data.size : data.length;
    write(`${id} 0 obj\n<< ${dictionary} /Length ${length} >>\nstream\n`);
    push(data);
    write("\nendstream\nendobj\n");
  };

  return {
    jpeg: (bytes, width, height) => {
      const id = allocate();
      stream(
        id,
        `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
        bytes
      );
      return id;
    },
    maskedImage: async (rgb, alpha, width, height) => {
      const [packedRgb, packedAlpha] = await Promise.all([compress(rgb), compress(alpha)]);
      const maskId = allocate();
      stream(
        maskId,
        `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`,
        packedAlpha
      );
      const id = allocate();
      stream(
        id,
        `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /SMask ${maskId} 0 R`,
        packedRgb
      );
      return id;
    },
    page: async page => {
      const contentId = allocate();
      stream(contentId, "/Filter /FlateDecode", await compress(encoder.encode(page.content)));
      const images = [...page.images].map(([name, id]) => `/${name} ${id} 0 R`).join(" ");
      const id = allocate();
      object(
        id,
        `<< /Type /Page /Parent 2 0 R /MediaBox ${rect(page.media)} /TrimBox ${rect(page.trim)} /BleedBox ${rect(page.bleed)} /CropBox ${rect(page.media)} /Resources << /XObject << ${images} >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(id);
      return id;
    },
    finish: info => {
      object(1, "<< /Type /Catalog /Pages 2 0 R >>");
      object(2, `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
      const infoId = allocate();
      object(infoId, `<< /Title ${pdfText(info.title)} /Producer (LibrePhotos) >>`);
      const start = offset;
      const size = count + 1;
      let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
      for (let id = 1; id < size; id++) table += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`;
      write(`${table}trailer\n<< /Size ${size} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${start}\n%%EOF\n`);
      return new Blob(parts, { type: "application/pdf" });
    },
    size: () => offset,
  };
}
