import type { LocalMapPoint, LocalMapPoints } from "@librephotos/local-db";
import { describe, expect, it } from "vitest";
import {
  CLUSTER_MAX_ZOOM,
  builtClusters,
  clusterPoints,
  clusterPointsInSlices,
  countLabel,
  expansionZoom,
  fitView,
  memberPoints,
  nearestCopyX,
  opensSpot,
  sameMapPoints,
  spotOf,
  viewBounds,
  zoomAround,
} from "./clusters";
import { screenOf } from "../../chrome/edit/mapMath";

const MUNICH: LocalMapPoint = [48.13743, 11.57549, 3];
const MUNICH_EAST: LocalMapPoint = [48.13743, 11.58, 2];
const BERLIN: LocalMapPoint = [52.52001, 13.40495, 1];
const FIJI: LocalMapPoint = [-17.71337, 178.06503, 4];
const POINTS = [MUNICH, MUNICH_EAST, BERLIN];
const SAMOA: LocalMapPoint = [-13.75903, -172.10462, 2];

const indexes = (points: readonly LocalMapPoint[], found: readonly LocalMapPoint[]) => found.map(p => points.indexOf(p)).sort((a, b) => a - b);

function many(n: number): LocalMapPoint[] {
  return Array.from({ length: n }, (_, i): LocalMapPoint => [((i * 7919) % 17000) / 100 - 85, ((i * 104729) % 35000) / 100 - 175, 1 + (i % 3)]);
}

describe("clusterPoints", () => {
  it("joins points closer than the radius and sums their photos", () => {
    const clusters = clusterPoints(POINTS, 3);
    expect(clusters.map(c => [c.photos, indexes(POINTS, memberPoints(POINTS, c))])).toEqual([[6, [0, 1, 2]]]);
  });

  it("splits a cluster as the map zooms in", () => {
    const clusters = clusterPoints(POINTS, 8);
    expect(clusters.map(c => [c.photos, indexes(POINTS, memberPoints(POINTS, c))])).toEqual([
      [5, [0, 1]],
      [1, [2]],
    ]);
  });

  it("places a cluster at the centre of its photos", () => {
    const [munich] = clusterPoints([MUNICH, MUNICH_EAST], 8);
    expect(munich?.lat).toBeCloseTo(48.13743);
    expect(munich?.lon).toBeCloseTo((11.57549 * 3 + 11.58 * 2) / 5);
  });

  it("keeps every spot apart past the last clustering zoom", () => {
    expect(clusterPoints(POINTS, CLUSTER_MAX_ZOOM + 1)).toHaveLength(3);
  });

  it("is the same for the same points, and built once per zoom", () => {
    expect(clusterPoints(POINTS, 6)).toBe(clusterPoints(POINTS, 6));
    expect(clusterPoints([...POINTS], 6)).toEqual(clusterPoints(POINTS, 6));
  });

  it("clusters 200,000 spots at every zoom and keeps every photo", () => {
    const points = many(200_000);
    const photos = points.reduce((sum, p) => sum + p[2], 0);
    for (let z = 1; z <= CLUSTER_MAX_ZOOM + 1; z++) {
      expect(clusterPoints(points, z).reduce((sum, c) => sum + c.photos, 0)).toBe(photos);
    }
    const [biggest] = [...clusterPoints(points, 1)].sort((a, b) => b.size - a.size);
    if (!biggest) throw new Error("no cluster");
    expect(memberPoints(points, biggest)).toHaveLength(biggest.size);
  }, 60_000);

  it("builds a large map in short slices to the same clusters, and stops when asked", async () => {
    const points = many(50_000);
    expect(builtClusters(points, 2)).toBeNull();
    let slices = 0;
    const sliced = await clusterPointsInSlices(points, 2, () => {
      slices++;
      return false;
    });
    expect(slices).toBeGreaterThan(1);
    expect(sliced).toBe(builtClusters(points, 2));
    expect(sliced).toEqual(clusterPoints([...points], 2));
    const other = many(50_001);
    expect(await clusterPointsInSlices(other, 2, () => true)).toBeNull();
    expect(builtClusters(other, 2)).toBeNull();
  }, 60_000);
});

describe("sameMapPoints", () => {
  const data = (n: number): LocalMapPoints => ({
    points: [[48, 11, n]],
    photoCount: n,
    places: { names: [{ country: "Germany", region: "Bavaria", town: "Munich" }], at: [[48, 11, 0, n]] },
  });

  it("tells a reload with the same points from a changed one", () => {
    expect(sameMapPoints(data(2), data(2))).toBe(true);
    expect(sameMapPoints(null, data(2))).toBe(false);
    expect(sameMapPoints(data(2), data(3))).toBe(false);
    const renamed = data(2);
    renamed.places.names = [{ country: "Germany", region: "Bavaria", town: "Munchen" }];
    expect(sameMapPoints(data(2), renamed)).toBe(false);
  });
});

describe("a click on a cluster", () => {
  it("zooms to where the cluster first splits", () => {
    const [all] = clusterPoints(POINTS, 3);
    if (!all) throw new Error("no cluster");
    const zoom = expansionZoom(all);
    expect(clusterPoints(POINTS, zoom).length).toBeGreaterThan(1);
    expect(clusterPoints(POINTS, zoom - 1).length).toBe(1);
  });

  it("opens a spot for a single point, or for a cluster at the last clustering zoom", () => {
    const [all] = clusterPoints(POINTS, 3);
    const [one] = clusterPoints([BERLIN], 4);
    if (!all || !one) throw new Error("no cluster");
    expect(opensSpot(all, 3)).toBe(false);
    expect(opensSpot(all, CLUSTER_MAX_ZOOM)).toBe(true);
    expect(opensSpot(one, 4)).toBe(true);
  });

  it("opens exactly its own points, with the area around them a metre to spare", () => {
    const [munich] = clusterPoints(POINTS, 8);
    if (!munich) throw new Error("no cluster");
    const spot = spotOf(POINTS, munich);
    expect(spot?.photos).toBe(5);
    expect(indexes(POINTS, spot?.points ?? [])).toEqual([0, 1]);
    expect(spot?.bounds.south).toBeCloseTo(48.13741, 8);
    expect(spot?.bounds.west).toBeCloseTo(11.57547, 8);
    expect(spot?.bounds.north).toBeCloseTo(48.13745, 8);
    expect(spot?.bounds.east).toBeCloseTo(11.58002, 8);
  });
});

describe("the view", () => {
  it("fits every point, no closer than the fit's last zoom", () => {
    const size = { w: 800, h: 600 };
    const view = fitView(POINTS, size);
    for (const [lat, lon] of POINTS) {
      const at = screenOf({ lat, lon }, view.center, view.zoom, size);
      expect(at.x).toBeGreaterThanOrEqual(40);
      expect(at.x).toBeLessThanOrEqual(760);
      expect(at.y).toBeGreaterThanOrEqual(40);
      expect(at.y).toBeLessThanOrEqual(560);
    }
    expect(fitView([BERLIN], size).zoom).toBe(10);
    expect(fitView([], size)).toEqual({ center: { lat: 20, lon: 0 }, zoom: 2 });
  });

  it("fits 200,000 points without spreading them into an argument list", () => {
    const view = fitView(many(200_000), { w: 800, h: 600 });
    expect(view.zoom).toBeGreaterThanOrEqual(1);
  });

  it("fits points on both sides of the antimeridian across it, not across the world", () => {
    const size = { w: 800, h: 600 };
    const view = fitView([FIJI, SAMOA], size);
    expect(view.zoom).toBeGreaterThanOrEqual(4);
    expect(Math.abs(view.center.lon)).toBeGreaterThan(170);
    for (const [lat, lon] of [FIJI, SAMOA]) {
      const at = screenOf({ lat, lon }, view.center, view.zoom, size);
      expect(nearestCopyX(at.x, size.w, view.zoom)).toBeGreaterThanOrEqual(40);
      expect(nearestCopyX(at.x, size.w, view.zoom)).toBeLessThanOrEqual(760);
    }
  });

  it("reaches the poles when the view shows the whole height of the map", () => {
    expect(viewBounds({ center: { lat: 0, lon: 0 }, zoom: 1 }, { w: 1200, h: 600 })).toEqual({ south: -90, west: -180, north: 90, east: 180 });
    const munich = viewBounds({ center: { lat: 48, lon: 11 }, zoom: 8 }, { w: 800, h: 600 });
    expect(munich.north).toBeLessThan(85);
    expect(munich.south).toBeGreaterThan(-85);
  });

  it("reads its bounds as the server's, wrapping across the antimeridian", () => {
    const size = { w: 512, h: 512 };
    const pacific = viewBounds({ center: { lat: -15, lon: 180 }, zoom: 4 }, size);
    expect(pacific.west).toBeGreaterThan(pacific.east);
    expect(pacific.west).toBeCloseTo(157.5, 3);
    expect(pacific.east).toBeCloseTo(-157.5, 3);
    expect(viewBounds({ center: { lat: 0, lon: 0 }, zoom: 1 }, { w: 1200, h: 600 })).toMatchObject({ west: -180, east: 180 });
  });

  it("keeps the point under the cursor in place when zooming", () => {
    const size = { w: 800, h: 600 };
    const view = { center: { lat: 48, lon: 11 }, zoom: 6 };
    const cursor = { x: 600, y: 200 };
    const before = screenOf({ lat: 49, lon: 13 }, view.center, view.zoom, size);
    const next = zoomAround(view, size, before, 7);
    const after = screenOf({ lat: 49, lon: 13 }, next.center, next.zoom, size);
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
    expect(zoomAround(view, size, cursor, 6).center.lat).toBeCloseTo(48, 6);
  });

  it("draws a point on the copy of the world nearest the middle", () => {
    expect(nearestCopyX(4096 + 100, 800, 4)).toBe(100);
    expect(nearestCopyX(-3900, 800, 4)).toBe(196);
    const fiji = screenOf({ lat: FIJI[0], lon: FIJI[1] }, { lat: -15, lon: -175 }, 5, { w: 800, h: 600 });
    expect(nearestCopyX(fiji.x, 800, 5)).toBeGreaterThan(0);
  });
});

describe("countLabel", () => {
  it("shortens thousands like the web map", () => {
    expect([countLabel(7), countLabel(512), countLabel(3210), countLabel(12_340)]).toEqual(["7", "512", "3.2k", "12.3k"]);
  });
});
