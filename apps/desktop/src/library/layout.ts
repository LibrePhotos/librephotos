export const GAP = 4;
export const DAY_HEADER = 32;
const GROUP_GAP = 28;
const INLINE_GAP = 24;
const INLINE_MIN_WIDTH = 170;
export const SECTION_HEADER = 64;
const SECTION_GAP = 12;
export const FALLBACK_ASPECT = 3 / 2;

export function minAspectRatio(width: number, scale = 1): number {
  if (width <= 480) return 2.8 * scale;
  if (width <= 800) return 4 * scale;
  if (width <= 1280) return 5.9 * scale;
  if (width <= 1920) return 6.2 * scale;
  return 7.5 * scale;
}

export type Source = 0 | 1;

export type Part =
  | { kind: "section"; title: string; count: number; id: string }
  | { kind: "group"; label: string | null; day: number | null; count: number; source: Source; start: number; end: number };

export type LaidTile = { source: Source; index: number; left: number; width: number };

export type Block =
  | { kind: "section"; top: number; height: number; title: string; count: number; id: string }
  | { kind: "header"; top: number; height: number; left: number; width: number; label: string; day: number | null; count: number; bottom: number }
  | { kind: "row"; top: number; height: number; tiles: LaidTile[]; head: number };

export type Layout = { blocks: Block[]; height: number };

export function justify(parts: Part[], width: number, aspect: (source: Source, index: number) => number, scale = 1): Layout {
  const blocks: Block[] = [];
  if (width <= 0) return { blocks, height: 0 };
  const minRatio = minAspectRatio(width, scale);
  const target = Math.round(width / minRatio);
  let top = 0;

  let lineHeaders: Extract<Block, { kind: "header" }>[] = [];
  let lineTiles: LaidTile[] = [];
  let lineRight: number | null = null;
  const closeLine = () => {
    if (lineRight === null) return;
    const head = blocks.length;
    for (const h of lineHeaders) blocks.push({ ...h, bottom: top + DAY_HEADER + target });
    blocks.push({ kind: "row", top: top + DAY_HEADER, height: target, tiles: lineTiles, head });
    top += DAY_HEADER + target + GAP + GROUP_GAP;
    lineHeaders = [];
    lineTiles = [];
    lineRight = null;
  };

  for (const part of parts) {
    if (part.kind === "section") {
      closeLine();
      blocks.push({ kind: "section", top, height: SECTION_HEADER, title: part.title, count: part.count, id: part.id });
      top += SECTION_HEADER + SECTION_GAP;
      continue;
    }
    const { source, start, end, label } = part;
    if (end <= start) continue;
    let ratioSum = 0;
    for (let i = start; i < end; i++) ratioSum += aspect(source, i);
    const shortWidth = ratioSum * target + GAP * (end - start - 1);

    if (label !== null && shortWidth <= width) {
      const w = Math.max(shortWidth, INLINE_MIN_WIDTH);
      if (lineRight !== null && lineRight + INLINE_GAP + w > width) closeLine();
      const left: number = lineRight === null ? 0 : lineRight + INLINE_GAP;
      lineHeaders.push({
        kind: "header",
        top,
        height: DAY_HEADER,
        left,
        width: Math.min(w, width - left),
        label,
        day: part.day,
        count: part.count,
        bottom: 0,
      });
      let x = left;
      for (let i = start; i < end; i++) {
        const l = Math.round(x);
        const r = Math.round(x + target * aspect(source, i));
        lineTiles.push({ source, index: i, left: l, width: r - l });
        x = r + GAP;
      }
      lineRight = left + w;
      continue;
    }

    closeLine();
    const head = label === null ? -1 : blocks.length;
    const header: Extract<Block, { kind: "header" }> | null =
      label === null ? null : { kind: "header", top, height: DAY_HEADER, left: 0, width, label, day: part.day, count: part.count, bottom: 0 };
    if (header) blocks.push(header);
    let y = top + (header ? DAY_HEADER : 0);
    let rowStart = start;
    let rowRatio = 0;
    for (let i = start; i < end; i++) {
      rowRatio += aspect(source, i);
      if (rowRatio < minRatio && i + 1 < end) continue;
      const n = i + 1 - rowStart;
      const available = width - GAP * (n - 1);
      const full = rowRatio >= minRatio;
      const h = Math.round(available / Math.max(rowRatio, minRatio));
      const tiles: LaidTile[] = [];
      let x = 0;
      for (let j = rowStart; j <= i; j++) {
        const l = Math.round(x);
        const r = full && j === i ? width : Math.round(x + h * aspect(source, j));
        tiles.push({ source, index: j, left: l, width: r - l });
        x = r + GAP;
      }
      blocks.push({ kind: "row", top: y, height: h, tiles, head });
      y += h + GAP;
      rowStart = i + 1;
      rowRatio = 0;
    }
    if (header) header.bottom = y - GAP;
    top = y + GROUP_GAP;
  }
  closeLine();
  return { blocks, height: Math.max(0, top - GROUP_GAP - GAP) };
}

export function firstBlockAt(blocks: Block[], y: number): number {
  let lo = 0;
  let hi = blocks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const b = blocks[mid];
    if (!b) break;
    if (b.top + b.height < y) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function blocksToRender(blocks: Block[], top: number, bottom: number): number[] {
  const from = firstBlockAt(blocks, top);
  const out: number[] = [];
  const first = blocks[from];
  if (first && first.kind === "row" && first.head >= 0) {
    for (let h = first.head; h < from && blocks[h]?.kind === "header"; h++) out.push(h);
  }
  for (let b = from; b < blocks.length; b++) {
    const block = blocks[b];
    if (!block || block.top > bottom) break;
    out.push(b);
  }
  return out;
}
