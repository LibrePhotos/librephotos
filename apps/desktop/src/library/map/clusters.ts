import { mapPointBounds, type LocalMapBounds, type LocalMapPoint } from "@librephotos/local-db";
import { MAX_ZOOM, MIN_ZOOM, TILE_SIZE, pointAt, project, unproject, type LatLon } from "../../chrome/edit/mapMath";

export const CLUSTER_RADIUS_PX = 50;
export const CLUSTER_MAX_ZOOM = 14;
export const FIT_PADDING_PX = 40;
export const FIT_MAX_ZOOM = 10;
export const WORLD_VIEW = { center: { lat: 20, lon: 0 }, zoom: 2 } as const;

const EDGE_DECIMALS = 4;

export type Cluster = {
  key: string;
  lat: number;
  lon: number;
  nx: number;
  ny: number;
  photos: number;
  size: number;
  first: number;
  splits: number;
  children: readonly Cluster[];
};

export type MapView = { center: LatLon; zoom: number };

export type MapSpot = { lat: number; lon: number; photos: number; points: readonly LocalMapPoint[]; bounds: LocalMapBounds };

type Hierarchy = { radius: number; maxZoom: number; levels: Map<number, readonly Cluster[]> };

const hierarchies = new WeakMap<readonly LocalMapPoint[], Hierarchy>();

const unitX = (lon: number) => (lon + 180) / 360;

const unitY = (lat: number) => project({ lat, lon: 0 }, 0).y / TILE_SIZE;

function leaves(points: readonly LocalMapPoint[], maxZoom: number): Cluster[] {
  const out = points.map(([lat, lon, photos], i): Cluster => ({ key: `p${i}`, lat, lon, nx: unitX(lon), ny: unitY(lat), photos, size: 1, first: i, splits: maxZoom + 1, children: [] }));
  return out.sort((a, b) => b.photos - a.photos || a.first - b.first);
}

function joined(members: readonly Cluster[], zoom: number): Cluster {
  const [only] = members;
  if (members.length === 1 && only) return only;
  let photos = 0;
  let size = 0;
  let first = Infinity;
  let sumLat = 0;
  let sumLon = 0;
  for (const m of members) {
    photos += m.photos;
    size += m.size;
    first = Math.min(first, m.first);
    sumLat += m.lat * m.photos;
    sumLon += m.lon * m.photos;
  }
  const lat = sumLat / photos;
  const lon = sumLon / photos;
  return { key: `c${first}-${size}`, lat, lon, nx: unitX(lon), ny: unitY(lat), photos, size, first, splits: zoom + 1, children: members };
}

type Grid = {
  mask: number;
  used: Uint8Array;
  cellX: Int32Array;
  cellY: Int32Array;
  head: Int32Array;
};

function gridFor(items: number): Grid {
  let cap = 16;
  while (cap < items * 2) cap *= 2;
  return { mask: cap - 1, used: new Uint8Array(cap), cellX: new Int32Array(cap), cellY: new Int32Array(cap), head: new Int32Array(cap).fill(-1) };
}

function slot(g: Grid, cx: number, cy: number): number {
  let h = (Math.imul(cx, 0x9e3779b1) ^ Math.imul(cy, 0x85ebca6b)) & g.mask;
  while (g.used[h] === 1 && (g.cellX[h] !== cx || g.cellY[h] !== cy)) h = (h + 1) & g.mask;
  return h;
}

function merge(items: readonly Cluster[], zoom: number, radius: number): Cluster[] {
  const world = TILE_SIZE * 2 ** zoom;
  const cell = radius * 2;
  const reach = radius * radius;
  const grid = gridFor(items.length);
  const seedX = new Float64Array(items.length);
  const seedY = new Float64Array(items.length);
  const next = new Int32Array(items.length);
  const members: Cluster[][] = [];
  for (const item of items) {
    const x = item.nx * world;
    const y = item.ny * world;
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    const sideX = x - cx * cell < radius ? -1 : 1;
    const sideY = y - cy * cell < radius ? -1 : 1;
    let near = -1;
    let best = reach;
    for (let i = 0; i < 4; i++) {
      {
        const h = slot(grid, cx + (i & 1 ? sideX : 0), cy + (i & 2 ? sideY : 0));
        if (grid.used[h] !== 1) continue;
        for (let s = grid.head[h] ?? -1; s >= 0; s = next[s] ?? -1) {
          const d = ((seedX[s] ?? 0) - x) ** 2 + ((seedY[s] ?? 0) - y) ** 2;
          if (d <= best) {
            best = d;
            near = s;
          }
        }
      }
    }
    const group = members[near];
    if (group) {
      group.push(item);
      continue;
    }
    const s = members.length;
    seedX[s] = x;
    seedY[s] = y;
    members.push([item]);
    const h = slot(grid, cx, cy);
    if (grid.used[h] !== 1) {
      grid.used[h] = 1;
      grid.cellX[h] = cx;
      grid.cellY[h] = cy;
    }
    next[s] = grid.head[h] ?? -1;
    grid.head[h] = s;
  }
  return members.map(m => joined(m, zoom));
}

function hierarchyOf(points: readonly LocalMapPoint[], radius: number, maxZoom: number): Hierarchy {
  const known = hierarchies.get(points);
  if (known && known.radius === radius && known.maxZoom === maxZoom) return known;
  const fresh: Hierarchy = { radius, maxZoom, levels: new Map([[maxZoom + 1, leaves(points, maxZoom)]]) };
  hierarchies.set(points, fresh);
  return fresh;
}

export function clusterPoints(
  points: readonly LocalMapPoint[],
  zoom: number,
  radius = CLUSTER_RADIUS_PX,
  maxZoom = CLUSTER_MAX_ZOOM,
): readonly Cluster[] {
  const h = hierarchyOf(points, radius, maxZoom);
  const want = Math.min(maxZoom + 1, Math.max(MIN_ZOOM, Math.floor(zoom)));
  let z = want;
  while (!h.levels.has(z)) z++;
  let level = h.levels.get(z) ?? [];
  while (z > want) {
    z--;
    level = merge(level, z, radius);
    h.levels.set(z, level);
  }
  return level;
}

export const expansionZoom = (cluster: Cluster): number => cluster.splits;

export const opensSpot = (cluster: Cluster, zoom: number, maxZoom = CLUSTER_MAX_ZOOM): boolean => cluster.size === 1 || zoom >= maxZoom;

export function memberPoints(points: readonly LocalMapPoint[], cluster: Cluster): LocalMapPoint[] {
  const out: LocalMapPoint[] = [];
  const stack: Cluster[] = [cluster];
  for (let c = stack.pop(); c; c = stack.pop()) {
    if (c.children.length === 0) {
      const p = points[c.first];
      if (p) out.push(p);
    } else {
      for (const child of c.children) stack.push(child);
    }
  }
  return out;
}

export function spotOf(points: readonly LocalMapPoint[], cluster: Cluster): MapSpot | null {
  const members = memberPoints(points, cluster);
  const bounds = mapPointBounds(members);
  return bounds && { lat: cluster.lat, lon: cluster.lon, photos: cluster.photos, points: members, bounds };
}

const clampLat = (lat: number) => Math.min(90, Math.max(-90, lat));

const round = (v: number) => Math.round(v * 10 ** EDGE_DECIMALS) / 10 ** EDGE_DECIMALS;

export function viewBounds(view: MapView, size: { w: number; h: number }): LocalMapBounds {
  const nw = pointAt(view.center, view.zoom, size, { x: 0, y: 0 });
  const se = pointAt(view.center, view.zoom, size, { x: size.w, y: size.h });
  const world = TILE_SIZE * 2 ** view.zoom;
  const middle = project(view.center, view.zoom).y;
  const north = middle - size.h / 2 <= 0 ? 90 : round(clampLat(nw.lat));
  const south = middle + size.h / 2 >= world ? -90 : round(clampLat(se.lat));
  if (size.w >= world) return { south, west: -180, north, east: 180 };
  return { south, west: round(nw.lon), north, east: round(se.lon) };
}

type Extent = { south: number; north: number; west: number; east: number };

function extentOf(points: readonly LocalMapPoint[]): Extent {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  let shiftedWest = Infinity;
  let shiftedEast = -Infinity;
  for (const [lat, lon] of points) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    const shifted = lon < 0 ? lon + 360 : lon;
    shiftedWest = Math.min(shiftedWest, shifted);
    shiftedEast = Math.max(shiftedEast, shifted);
  }
  return shiftedEast - shiftedWest < east - west ? { south, north, west: shiftedWest, east: shiftedEast } : { south, north, west, east };
}

export function fitView(points: readonly LocalMapPoint[], size: { w: number; h: number }, padding = FIT_PADDING_PX, maxZoom = FIT_MAX_ZOOM): MapView {
  if (points.length === 0 || size.w <= 0 || size.h <= 0) return { center: { ...WORLD_VIEW.center }, zoom: WORLD_VIEW.zoom };
  const { north, south, west, east } = extentOf(points);
  let zoom = MIN_ZOOM;
  for (let z = Math.min(maxZoom, MAX_ZOOM); z >= MIN_ZOOM; z--) {
    const a = project({ lat: north, lon: west }, z);
    const b = project({ lat: south, lon: east }, z);
    if (b.x - a.x + 2 * padding <= size.w && b.y - a.y + 2 * padding <= size.h) {
      zoom = z;
      break;
    }
  }
  const a = project({ lat: north, lon: west }, zoom);
  const b = project({ lat: south, lon: east }, zoom);
  return { center: unproject({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, zoom), zoom };
}

export function nearestCopyX(x: number, viewW: number, zoom: number): number {
  const world = TILE_SIZE * 2 ** zoom;
  const shift = Math.round((viewW / 2 - x) / world);
  return x + shift * world;
}

export function zoomAround(view: MapView, size: { w: number; h: number }, at: { x: number; y: number }, zoom: number): MapView {
  const anchor = pointAt(view.center, view.zoom, size, at);
  const p = project(anchor, zoom);
  return { center: unproject({ x: p.x - at.x + size.w / 2, y: p.y - at.y + size.h / 2 }, zoom), zoom };
}

export function countLabel(photos: number): string {
  if (photos < 1000) return String(photos);
  return `${Math.round(photos / 100) / 10}k`;
}
