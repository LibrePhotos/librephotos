export type FilmstripTile = Readonly<{ x: number; width: number; time: number }>;

export type FilmstripLayout = Readonly<{ step: number; tiles: readonly FilmstripTile[] }>;

export type FilmstripSpan = Readonly<{
  from: number;
  to: number;
  width: number;
  height: number;
  aspect: number;
  visibleLeft?: number;
  visibleRight?: number;
}>;

const MIN_STEP = 1 / 30;

export function stepFor(secondsPerTile: number): number {
  if (!(secondsPerTile > 0) || !Number.isFinite(secondsPerTile)) return 1;
  return Math.max(MIN_STEP, 2 ** Math.ceil(Math.log2(secondsPerTile)));
}

const roundTime = (time: number) => Math.round(time * 1000) / 1000;

export function filmstripLayout(span: FilmstripSpan): FilmstripLayout {
  const { from, to, width, height } = span;
  const duration = to - from;
  if (!(duration > 0) || !(width > 0) || !(height > 0)) return { step: 1, tiles: [] };
  const tileWidth = Math.max(8, height * (span.aspect > 0 ? span.aspect : 16 / 9));
  const pixelsPerSecond = width / duration;
  const step = stepFor(tileWidth / pixelsPerSecond);
  const stepWidth = step * pixelsPerSecond;
  const left = Math.max(0, span.visibleLeft ?? 0);
  const right = Math.min(width, span.visibleRight ?? width);
  const first = Math.max(0, Math.floor(left / stepWidth));
  const last = Math.ceil(right / stepWidth);
  const tiles: FilmstripTile[] = [];
  for (let index = first; index < last; index++) {
    const x = index * stepWidth;
    if (x >= width) break;
    const time = Math.min(to, from + (index + 0.5) * step);
    tiles.push({ x, width: Math.min(stepWidth, width - x), time: roundTime(time) });
  }
  return { step, tiles };
}
