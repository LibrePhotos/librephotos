const MARGIN = 24;

export function followScroll(x: number, scrollLeft: number, width: number, playing: boolean): number | null {
  if (x >= scrollLeft && x <= scrollLeft + width - MARGIN) return null;
  return Math.max(0, playing ? x - 40 : x - width / 2);
}

export function movieFits(origin: number, total: number, pps: number, width: number): boolean {
  return origin + total * pps <= width;
}
