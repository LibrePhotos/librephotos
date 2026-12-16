export const VIEW_WIDTH = 1000;

export type LiveTextBlock = { text: string; box: readonly (readonly number[])[] };

export type PlacedBlock = { text: string; x: number; y: number; width: number; height: number; angle: number };

export function placeBlock(block: LiveTextBlock, viewHeight: number): PlacedBlock | null {
  if (!block.text || block.box.length !== 4) return null;
  const corners = block.box.map(([nx = NaN, ny = NaN]) => ({ x: nx * VIEW_WIDTH, y: ny * viewHeight }));
  const [topLeft, topRight, , bottomLeft] = corners;
  if (!topLeft || !topRight || !bottomLeft) return null;
  const width = Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y);
  const height = Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y);
  if (!(width > 0) || !(height > 0)) return null;
  const angle = (Math.atan2(topRight.y - topLeft.y, topRight.x - topLeft.x) * 180) / Math.PI;
  return { text: block.text, x: topLeft.x, y: topLeft.y, width, height, angle };
}
