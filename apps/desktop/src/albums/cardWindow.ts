export type CardWindow = {
  columns: number;
  rowHeight: number;
  height: number;
  first: number;
  end: number;
  offset: number;
};

export type CardWindowInput = {
  count: number;
  width: number;
  minWidth: number;
  gap: number;
  ratio: number;
  top: number;
  viewport: number;
  overscan: number;
};

export function cardWindow({ count, width, minWidth, gap, ratio, top, viewport, overscan }: CardWindowInput): CardWindow {
  const columns = Math.max(1, Math.floor((width + gap) / (minWidth + gap)));
  const cardWidth = Math.max(0, (width - gap * (columns - 1)) / columns);
  const rowHeight = cardWidth * ratio;
  const stride = rowHeight + gap;
  const rows = Math.ceil(count / columns);
  const height = rows === 0 ? 0 : rows * stride - gap;
  if (stride <= 0) return { columns, rowHeight, height, first: 0, end: Math.min(count, columns * overscan), offset: 0 };
  const firstRow = Math.max(0, Math.floor(top / stride) - overscan);
  const endRow = Math.min(rows, Math.ceil((top + viewport) / stride) + overscan);
  return {
    columns,
    rowHeight,
    height,
    first: Math.min(count, firstRow * columns),
    end: Math.min(count, Math.max(firstRow, endRow) * columns),
    offset: firstRow * stride,
  };
}
