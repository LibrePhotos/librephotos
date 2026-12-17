import type { FilmstripTile } from "./filmstripLayout";

export type Frame = Readonly<{ width: number; height: number }>;

export type TileCanvas<F extends Frame> = Readonly<{
  drawImage: (
    image: F,
    sourceX: number,
    sourceY: number,
    sourceWidth: number,
    sourceHeight: number,
    x: number,
    y: number,
    width: number,
    height: number
  ) => void;
}>;

export function drawCover<F extends Frame>(
  context: TileCanvas<F>,
  frame: F,
  x: number,
  width: number,
  height: number
): void {
  if (frame.width <= 0 || frame.height <= 0 || width <= 0 || height <= 0) return;
  const scale = Math.max(width / frame.width, height / frame.height);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (frame.width - sourceWidth) / 2;
  const sourceY = (frame.height - sourceHeight) / 2;
  context.drawImage(frame, sourceX, sourceY, sourceWidth, sourceHeight, x, 0, width, height);
}

export function drawTiles<F extends Frame>(
  context: TileCanvas<F>,
  tiles: readonly FilmstripTile[],
  frames: ReadonlyMap<number, F>,
  offset: number,
  height: number
): number {
  let last: F | null = null;
  let drawn = 0;
  for (const tile of tiles) {
    const frame: F | null = frames.get(tile.time) ?? last;
    if (frame === null) continue;
    if (frames.has(tile.time)) drawn++;
    last = frame;
    drawCover(context, frame, tile.x - offset, tile.width + 0.5, height);
  }
  return drawn;
}
