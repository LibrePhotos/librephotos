import {
  fitView,
  MAX_MAP_ZOOM,
  nearestCopyX,
  project,
  TILE_SIZE,
  type GeoBounds,
  type MapSize,
  type MapView,
} from "./mapGeometry";

export const CELL_PX = 64;
export const MARKER_SIZE = 52;
const ZOOM_PADDING = 72;

export type MapCover = { photoId: string; imageHash: string; type: string };

export type MapCell = {
  count: number;
  lat: number;
  lon: number;
  bounds: GeoBounds;
  cover: MapCover | null;
};

export type MapCluster = MapCell & { key: string; x: number; y: number };

export type ClusterTap =
  | { kind: "photo"; cover: MapCover }
  | { kind: "zoom"; view: MapView }
  | { kind: "spot"; bounds: GeoBounds; count: number };

export function cellDegrees(zoom: number, lat: number): { lon: number; lat: number } {
  const lon = (CELL_PX / (TILE_SIZE * 2 ** zoom)) * 360;
  const scale = Math.max(0.05, Math.cos((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180));
  return { lon, lat: lon * scale };
}

function union(a: GeoBounds, b: GeoBounds): GeoBounds {
  return {
    south: Math.min(a.south, b.south),
    west: Math.min(a.west, b.west),
    north: Math.max(a.north, b.north),
    east: Math.max(a.east, b.east),
  };
}

export function mergeCells(cells: readonly MapCell[], view: MapView, distancePx = MARKER_SIZE): MapCluster[] {
  const sorted = [...cells].sort((a, b) => b.count - a.count);
  const clusters: MapCluster[] = [];
  for (const cell of sorted) {
    const point = project({ lat: cell.lat, lon: cell.lon }, view.zoom);
    const x = nearestCopyX(point.x, view);
    const near = clusters.find((c) => Math.hypot(c.x - x, c.y - point.y) < distancePx);
    if (near) {
      const total = near.count + cell.count;
      near.lat = (near.lat * near.count + cell.lat * cell.count) / total;
      near.lon = (near.lon * near.count + cell.lon * cell.count) / total;
      near.x = (near.x * near.count + x * cell.count) / total;
      near.y = (near.y * near.count + point.y * cell.count) / total;
      near.count = total;
      near.bounds = union(near.bounds, cell.bounds);
      near.cover = near.cover ?? cell.cover;
    } else {
      clusters.push({ ...cell, key: `${cell.lat.toFixed(6)},${cell.lon.toFixed(6)}`, x, y: point.y });
    }
  }
  return clusters;
}

export function hitCluster(
  clusters: readonly MapCluster[],
  point: { x: number; y: number },
  radius = MARKER_SIZE / 2 + 6
): MapCluster | null {
  let best: MapCluster | null = null;
  let bestDistance = radius;
  for (const cluster of clusters) {
    const distance = Math.hypot(cluster.x - point.x, cluster.y - point.y);
    if (distance <= bestDistance) {
      best = cluster;
      bestDistance = distance;
    }
  }
  return best;
}

function splitsByMaxZoom(bounds: GeoBounds): boolean {
  const sw = project({ lat: bounds.south, lon: bounds.west }, MAX_MAP_ZOOM);
  const ne = project({ lat: bounds.north, lon: bounds.east }, MAX_MAP_ZOOM);
  return Math.hypot(ne.x - sw.x, sw.y - ne.y) >= MARKER_SIZE;
}

export function clusterTap(cluster: MapCluster, view: MapView, size: MapSize): ClusterTap {
  if (cluster.count === 1 && cluster.cover) return { kind: "photo", cover: cluster.cover };
  if (view.zoom < MAX_MAP_ZOOM && splitsByMaxZoom(cluster.bounds)) {
    const fitted = fitView(cluster.bounds, size, ZOOM_PADDING);
    if (fitted.zoom > view.zoom) return { kind: "zoom", view: fitted };
  }
  return { kind: "spot", bounds: cluster.bounds, count: cluster.count };
}

export function countLabel(count: number): string {
  if (count < 1000) return String(count);
  if (count < 10000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${Math.floor(count / 1000)}k`;
}
