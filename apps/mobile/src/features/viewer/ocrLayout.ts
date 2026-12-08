import type { PhotoOcrBlock } from "@librephotos/api-client";
import type { Rect } from "./FaceOverlay";

export type PlacedOcrBlock = {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  angle: number;
};

export function placeOcrBlock(block: PhotoOcrBlock, image: Rect): PlacedOcrBlock | null {
  if (!block.text.trim()) return null;
  const [topLeft, topRight, , bottomLeft] = block.box.map(([nx = Number.NaN, ny = Number.NaN]) => ({
    x: image.left + nx * image.width,
    y: image.top + ny * image.height,
  }));
  if (!topLeft || !topRight || !bottomLeft) return null;
  const across = { x: topRight.x - topLeft.x, y: topRight.y - topLeft.y };
  const down = { x: bottomLeft.x - topLeft.x, y: bottomLeft.y - topLeft.y };
  const width = Math.hypot(across.x, across.y);
  const height = Math.hypot(down.x, down.y);
  if (!(width > 0) || !(height > 0)) return null;
  const centerX = topLeft.x + across.x / 2 + down.x / 2;
  const centerY = topLeft.y + across.y / 2 + down.y / 2;
  return {
    text: block.text,
    left: centerX - width / 2,
    top: centerY - height / 2,
    width,
    height,
    angle: (Math.atan2(across.y, across.x) * 180) / Math.PI,
  };
}

export function placeOcrBlocks(blocks: readonly PhotoOcrBlock[], image: Rect | null): PlacedOcrBlock[] {
  if (!image) return [];
  return blocks.flatMap((block) => {
    const placed = placeOcrBlock(block, image);
    return placed ? [placed] : [];
  });
}
