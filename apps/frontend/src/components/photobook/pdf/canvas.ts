export type DrawingCanvas = Readonly<{
  context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
  toBlob: (type: string, quality?: number) => Promise<Blob>;
  release: () => void;
}>;

export const MAX_CANVAS_PIXELS = 16_000_000;

export function makeCanvas(width: number, height: number): DrawingCanvas {
  if (width * height > MAX_CANVAS_PIXELS) throw new Error("canvas_too_large");
  if (typeof OffscreenCanvas === "function") {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no_canvas");
    return {
      context,
      toBlob: (type, quality) => canvas.convertToBlob({ type, quality }),
      release: () => {
        canvas.width = 1;
        canvas.height = 1;
      },
    };
  }
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("no_canvas");
  return {
    context,
    toBlob: (type, quality) =>
      new Promise((resolve, reject) =>
        canvas.toBlob(blob => (blob === null ? reject(new Error("no_blob")) : resolve(blob)), type, quality)
      ),
    release: () => {
      canvas.width = 1;
      canvas.height = 1;
    },
  };
}
