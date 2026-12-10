import { latToTileY, lonToTileX, tileSource } from "@/features/viewer/MapPreview";

export const TILE_SIZE = 256;
export const MIN_MAP_ZOOM = 2;
export const MAX_MAP_ZOOM = 19;

export type LatLon = { lat: number; lon: number };
export type MapView = { zoom: number; x: number; y: number };
export type MapSize = { width: number; height: number };
export type GeoBounds = { south: number; west: number; north: number; east: number };
export type WorldTile = { key: string; source: ReturnType<typeof tileSource>; left: number; top: number };
export type Point = { x: number; y: number };

const EQUATOR_METRES_PER_PIXEL = 156543.03392;

export function clampZoom(zoom: number): number {
  return Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, Math.round(zoom)));
}

export function worldSize(zoom: number): number {
  return TILE_SIZE * 2 ** zoom;
}

export function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function project(point: LatLon, zoom: number): { x: number; y: number } {
  return { x: lonToTileX(point.lon, zoom) * TILE_SIZE, y: latToTileY(point.lat, zoom) * TILE_SIZE };
}

function lonAt(x: number, zoom: number): number {
  return (x / worldSize(zoom)) * 360 - 180;
}

function latAt(y: number, zoom: number): number {
  const n = worldSize(zoom);
  const clamped = Math.max(0, Math.min(n, y));
  return (Math.atan(Math.sinh(Math.PI * (1 - (2 * clamped) / n))) * 180) / Math.PI;
}

export function unproject(x: number, y: number, zoom: number): LatLon {
  return { lat: latAt(y, zoom), lon: wrapLon(lonAt(x, zoom)) };
}

export function clampY(y: number, zoom: number, height: number): number {
  const n = worldSize(zoom);
  if (n <= height) return n / 2;
  return Math.min(n - height / 2, Math.max(height / 2, y));
}

export function viewAt(centre: LatLon, zoom: number, height: number): MapView {
  const z = clampZoom(zoom);
  const { x, y } = project(centre, z);
  return { zoom: z, x, y: clampY(y, z, height) };
}

export function centreOf(view: MapView): LatLon {
  return unproject(view.x, view.y, view.zoom);
}

export function zoomView(view: MapView, nextZoom: number, height: number): MapView {
  const zoom = clampZoom(nextZoom);
  const factor = 2 ** (zoom - view.zoom);
  return { zoom, x: view.x * factor, y: clampY(view.y * factor, zoom, height) };
}

export function worldTiles(view: MapView, size: MapSize, overscan = 1): WorldTile[] {
  const n = 2 ** view.zoom;
  const left = view.x - size.width / 2;
  const top = view.y - size.height / 2;
  const firstX = Math.floor(left / TILE_SIZE) - overscan;
  const lastX = Math.floor((left + size.width) / TILE_SIZE) + overscan;
  const firstY = Math.max(0, Math.floor(top / TILE_SIZE) - overscan);
  const lastY = Math.min(n - 1, Math.floor((top + size.height) / TILE_SIZE) + overscan);
  const tiles: WorldTile[] = [];
  for (let ty = firstY; ty <= lastY; ty += 1) {
    for (let tx = firstX; tx <= lastX; tx += 1) {
      const x = ((tx % n) + n) % n;
      tiles.push({
        key: `${view.zoom}/${tx}/${ty}`,
        source: tileSource({ x, y: ty, z: view.zoom }),
        left: tx * TILE_SIZE,
        top: ty * TILE_SIZE,
      });
    }
  }
  return tiles;
}

export function viewBounds(view: MapView, size: MapSize, marginPx = 0): GeoBounds {
  const halfW = size.width / 2 + marginPx;
  const halfH = size.height / 2 + marginPx;
  return {
    south: latAt(view.y + halfH, view.zoom),
    north: latAt(view.y - halfH, view.zoom),
    west: lonAt(view.x - halfW, view.zoom),
    east: lonAt(view.x + halfW, view.zoom),
  };
}

export function fitView(bounds: GeoBounds, size: MapSize, padding: number, maxZoom = MAX_MAP_ZOOM): MapView {
  const inner = { width: Math.max(1, size.width - 2 * padding), height: Math.max(1, size.height - 2 * padding) };
  const centre = { lat: (bounds.south + bounds.north) / 2, lon: (bounds.west + bounds.east) / 2 };
  for (let zoom = clampZoom(maxZoom); zoom > MIN_MAP_ZOOM; zoom -= 1) {
    const sw = project({ lat: bounds.south, lon: bounds.west }, zoom);
    const ne = project({ lat: bounds.north, lon: bounds.east }, zoom);
    if (Math.abs(ne.x - sw.x) <= inner.width && Math.abs(sw.y - ne.y) <= inner.height) {
      return viewAt(centre, zoom, size.height);
    }
  }
  return viewAt(centre, MIN_MAP_ZOOM, size.height);
}

export function nearestCopyX(x: number, view: MapView): number {
  const n = worldSize(view.zoom);
  return x + Math.round((view.x - x) / n) * n;
}

export function toScreen(point: { x: number; y: number }, view: MapView, size: MapSize): { x: number; y: number } {
  return { x: point.x - view.x + size.width / 2, y: point.y - view.y + size.height / 2 };
}

export function toWorld(point: { x: number; y: number }, view: MapView, size: MapSize): { x: number; y: number } {
  return { x: point.x + view.x - size.width / 2, y: point.y + view.y - size.height / 2 };
}

export function metresPerPixel(lat: number, zoom: number): number {
  return (EQUATOR_METRES_PER_PIXEL * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

export function focalOffset(focalX: number, focalY: number, size: MapSize): Point {
  "worklet";
  return { x: focalX - size.width / 2, y: focalY - size.height / 2 };
}

export function pinchAnchor(centre: Point, focal: Point, scale: number): Point {
  "worklet";
  return { x: centre.x + focal.x / scale, y: centre.y + focal.y / scale };
}

export function pinchCentre(anchor: Point, focal: Point, scale: number): Point {
  "worklet";
  return { x: anchor.x - focal.x / scale, y: anchor.y - focal.y / scale };
}

export function snapSteps(scale: number, zoom: number): number {
  "worklet";
  const steps = Math.round(Math.log2(scale));
  return Math.max(MIN_MAP_ZOOM - zoom, Math.min(MAX_MAP_ZOOM - zoom, steps));
}
