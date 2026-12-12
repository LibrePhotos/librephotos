import type { LocalMapPoint } from "@librephotos/local-db";
import { describe, expect, it } from "vitest";
import {
  CLUSTER_MAX_ZOOM,
  boundsAround,
  clusterPoints,
  countLabel,
  expansionZoom,
  fitView,
  nearestCopyX,
  opensSpot,
  viewBounds,
  zoomAround,
} from "./clusters";
import { screenOf } from "../../chrome/edit/mapMath";

const MUNICH: LocalMapPoint = [48.13743, 11.57549, 3];
const MUNICH_EAST: LocalMapPoint = [48.13743, 11.58, 2];
const BERLIN: LocalMapPoint = [52.52001, 13.40495, 1];
const FIJI: LocalMapPoint = [-17.71337, 178.06503, 4];
const POINTS = [MUNICH, MUNICH_EAST, BERLIN];

describe("clusterPoints", () => {
  it("joins points closer than the radius and sums their photos", () => {
    const clusters = clusterPoints(POINTS, 3);
    expect(clusters.map(c => [c.photos, c.members])).toEqual([[6, [0, 1, 2]]]);
  });

  it("splits a cluster as the map zooms in", () => {
    const clusters = clusterPoints(POINTS, 8);
    expect(clusters.map(c => [c.photos, c.members])).toEqual([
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

  it("is the same for the same points", () => {
    expect(clusterPoints(POINTS, 6)).toEqual(clusterPoints(POINTS, 6));
  });
});

describe("a click on a cluster", () => {
  it("zooms to where the cluster first splits", () => {
    const [all] = clusterPoints(POINTS, 3);
    if (!all) throw new Error("no cluster");
    const zoom = expansionZoom(POINTS, all, 3);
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

  it("asks for the photos inside its points, with a metre to spare", () => {
    const b = boundsAround(POINTS, [0, 1]);
    expect(b?.south).toBeCloseTo(48.13741, 8);
    expect(b?.west).toBeCloseTo(11.57547, 8);
    expect(b?.north).toBeCloseTo(48.13745, 8);
    expect(b?.east).toBeCloseTo(11.58002, 8);
    expect(boundsAround(POINTS, [])).toBeNull();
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
