import type { LocalMapBounds, LocalMapPoint } from "@librephotos/local-db";
import { MAX_ZOOM, MIN_ZOOM, TILE_SIZE, pointAt, project, unproject, type LatLon } from "../../chrome/edit/mapMath";

export const CLUSTER_RADIUS_PX = 50;
export const CLUSTER_MAX_ZOOM = 14;
export const FIT_PADDING_PX = 40;
export const FIT_MAX_ZOOM = 10;
export const WORLD_VIEW = { center: { lat: 20, lon: 0 }, zoom: 2 } as const;

const POINT_MARGIN = 0.00002;
const EDGE_DECIMALS = 4;

export type Cluster = {
  key: string;
  lat: number;
  lon: number;
  photos: number;
  members: readonly number[];
};

export type MapView = { center: LatLon; zoom: number };

type Seed = { x: number; y: number; members: number[]; photos: number; sumLat: number; sumLon: number };

const cellOf = (v: number, size: number) => Math.floor(v / size);

export function clusterPoints(points: readonly LocalMapPoint[], zoom: number, radius = CLUSTER_RADIUS_PX, maxZoom = CLUSTER_MAX_ZOOM): Cluster[] {
  if (zoom > maxZoom) {
    return points.map(([lat, lon, photos], i) => ({ key: `p${i}`, lat, lon, photos, members: [i] }));
  }
  const order = points.map((_, i) => i).sort((a, b) => (points[b]?.[2] ?? 0) - (points[a]?.[2] ?? 0) || a - b);
  const grid = new Map<string, Seed[]>();
  const seeds: Seed[] = [];
  for (const i of order) {
    const point = points[i];
    if (!point) continue;
    const [lat, lon, photos] = point;
    const { x, y } = project({ lat, lon }, zoom);
    const cx = cellOf(x, radius);
    const cy = cellOf(y, radius);
    let joined: Seed | null = null;
    let best = radius * radius;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const seed of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
          const d = (seed.x - x) ** 2 + (seed.y - y) ** 2;
          if (d <= best) {
            best = d;
            joined = seed;
          }
        }
      }
    }
    if (joined) {
      joined.members.push(i);
      joined.photos += photos;
      joined.sumLat += lat * photos;
      joined.sumLon += lon * photos;
      continue;
    }
    const seed: Seed = { x, y, members: [i], photos, sumLat: lat * photos, sumLon: lon * photos };
    seeds.push(seed);
    const key = `${cx},${cy}`;
    grid.set(key, [...(grid.get(key) ?? []), seed]);
  }
  return seeds.map(s => {
    const members = [...s.members].sort((a, b) => a - b);
    if (members.length === 1) {
      const [lat, lon] = points[members[0] ?? 0] ?? [0, 0];
      return { key: `p${members[0]}`, lat, lon, photos: s.photos, members };
    }
    return { key: `c${members[0]}-${members.length}`, lat: s.sumLat / s.photos, lon: s.sumLon / s.photos, photos: s.photos, members };
  });
}

export function expansionZoom(points: readonly LocalMapPoint[], cluster: Cluster, zoom: number, maxZoom = CLUSTER_MAX_ZOOM): number {
  const first = cluster.members[0];
  for (let z = zoom + 1; z <= maxZoom; z++) {
    const holding = clusterPoints(points, z, CLUSTER_RADIUS_PX, maxZoom).find(c => first !== undefined && c.members.includes(first));
    if (holding && holding.members.length < cluster.members.length) return z;
  }
  return maxZoom + 1;
}

export const opensSpot = (cluster: Cluster, zoom: number, maxZoom = CLUSTER_MAX_ZOOM): boolean => cluster.members.length === 1 || zoom >= maxZoom;

const clampLat = (lat: number) => Math.min(90, Math.max(-90, lat));

export function boundsAround(points: readonly LocalMapPoint[], members: readonly number[]): LocalMapBounds | null {
  const located = members.flatMap(i => {
    const p = points[i];
    return p ? [p] : [];
  });
  if (located.length === 0) return null;
  const lats = located.map(p => p[0]);
  const lons = located.map(p => p[1]);
  return {
    south: clampLat(Math.min(...lats) - POINT_MARGIN),
    west: Math.max(-180, Math.min(...lons) - POINT_MARGIN),
    north: clampLat(Math.max(...lats) + POINT_MARGIN),
    east: Math.min(180, Math.max(...lons) + POINT_MARGIN),
  };
}

const round = (v: number) => Math.round(v * 10 ** EDGE_DECIMALS) / 10 ** EDGE_DECIMALS;

export function viewBounds(view: MapView, size: { w: number; h: number }): LocalMapBounds {
  const nw = pointAt(view.center, view.zoom, size, { x: 0, y: 0 });
  const se = pointAt(view.center, view.zoom, size, { x: size.w, y: size.h });
  const south = round(clampLat(se.lat));
  const north = round(clampLat(nw.lat));
  if (size.w >= TILE_SIZE * 2 ** view.zoom) return { south, west: -180, north, east: 180 };
  return { south, west: round(nw.lon), north, east: round(se.lon) };
}

export function fitView(points: readonly LocalMapPoint[], size: { w: number; h: number }, padding = FIT_PADDING_PX, maxZoom = FIT_MAX_ZOOM): MapView {
  if (points.length === 0 || size.w <= 0 || size.h <= 0) return { center: { ...WORLD_VIEW.center }, zoom: WORLD_VIEW.zoom };
  const lats = points.map(p => p[0]);
  const lons = points.map(p => p[1]);
  const north = Math.max(...lats);
  const south = Math.min(...lats);
  const west = Math.min(...lons);
  const east = Math.max(...lons);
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
