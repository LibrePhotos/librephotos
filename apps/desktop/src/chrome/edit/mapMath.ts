export const TILE_SIZE = 256;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 18;
const MAX_LAT = 85.05112878;

export type LatLon = { lat: number; lon: number };
export type Point = { x: number; y: number };
export type Tile = { key: string; x: number; y: number; z: number; left: number; top: number };

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));
}

export function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function project({ lat, lon }: LatLon, zoom: number): Point {
  const size = TILE_SIZE * 2 ** zoom;
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const rad = (clamped * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * size,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * size,
  };
}

export function unproject({ x, y }: Point, zoom: number): LatLon {
  const size = TILE_SIZE * 2 ** zoom;
  const lon = (x / size) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / size;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return { lat: Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)), lon: wrapLon(lon) };
}

export function pointAt(center: LatLon, zoom: number, view: { w: number; h: number }, at: Point): LatLon {
  const c = project(center, zoom);
  return unproject({ x: c.x + at.x - view.w / 2, y: c.y + at.y - view.h / 2 }, zoom);
}

export function screenOf(target: LatLon, center: LatLon, zoom: number, view: { w: number; h: number }): Point {
  const c = project(center, zoom);
  const p = project(target, zoom);
  return { x: p.x - c.x + view.w / 2, y: p.y - c.y + view.h / 2 };
}

export function panBy(center: LatLon, zoom: number, dx: number, dy: number): LatLon {
  const c = project(center, zoom);
  return unproject({ x: c.x - dx, y: c.y - dy }, zoom);
}

export function tilesFor(center: LatLon, zoom: number, view: { w: number; h: number }): Tile[] {
  const n = 2 ** zoom;
  const c = project(center, zoom);
  const left = c.x - view.w / 2;
  const top = c.y - view.h / 2;
  const tiles: Tile[] = [];
  const x0 = Math.floor(left / TILE_SIZE);
  const x1 = Math.floor((left + view.w) / TILE_SIZE);
  const y0 = Math.max(0, Math.floor(top / TILE_SIZE));
  const y1 = Math.min(n - 1, Math.floor((top + view.h) / TILE_SIZE));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const x = ((tx % n) + n) % n;
      tiles.push({ key: `${zoom}/${tx}/${ty}`, x, y: ty, z: zoom, left: tx * TILE_SIZE - left, top: ty * TILE_SIZE - top });
    }
  }
  return tiles;
}

export type ScaledTile = Tile & { size: number };

export const SCALED_TILES_PER_VIEW = 2;
export const MIN_SCALED_TILES = 64;

const tilesToCover = (view: { w: number; h: number }) => (Math.ceil(view.w / TILE_SIZE) + 1) * (Math.ceil(view.h / TILE_SIZE) + 1);

export function tilesAt(
  center: LatLon,
  zoom: number,
  view: { w: number; h: number },
  tileZoom: number,
  maxTiles = Math.max(MIN_SCALED_TILES, SCALED_TILES_PER_VIEW * tilesToCover(view)),
): ScaledTile[] {
  const scale = 2 ** (zoom - tileZoom);
  const inTiles = { w: view.w / scale, h: view.h / scale };
  const across = Math.ceil(inTiles.w / TILE_SIZE) + 1;
  const down = Math.min(2 ** tileZoom, Math.ceil(inTiles.h / TILE_SIZE) + 1);
  if (across * down > maxTiles) return [];
  return tilesFor(center, tileZoom, inTiles).map(t => ({ ...t, left: t.left * scale, top: t.top * scale, size: TILE_SIZE * scale }));
}

const NUMBER = /^-?\d+(?:[.,]\d+)?$/;
const DOTTED_PAIR = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/;

function readNumber(text: string): number | null {
  return NUMBER.test(text) ? Number(text.replace(",", ".")) : null;
}

function splitPair(text: string): [string, string] | null {
  const parts = text.includes(";") ? text.split(";") : text.replace(/\s*,\s+|\s+,\s*/g, " ").split(/\s+/);
  const [first, second, ...rest] = parts;
  if (first !== undefined && second !== undefined && rest.length === 0) return [first.trim(), second.trim()];
  const [, lat, lon] = DOTTED_PAIR.exec(text) ?? [];
  if (lat === undefined || lon === undefined || !text.includes(".")) return null;
  return [lat, lon];
}

export function parseCoordinates(text: string): LatLon | null {
  const pair = splitPair(text.trim());
  if (!pair) return null;
  const lat = readNumber(pair[0]);
  const lon = readNumber(pair[1]);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}
