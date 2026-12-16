import { cellDegrees, clusterTap, countLabel, hitCluster, mergeCells, type MapCell } from "./clusters";
import { MAX_MAP_ZOOM, project, viewAt } from "./mapGeometry";

const SIZE = { width: 400, height: 600 };

function cell(lat: number, lon: number, count: number, spread = 0): MapCell {
  return {
    count,
    lat,
    lon,
    bounds: { south: lat - spread, west: lon - spread, north: lat + spread, east: lon + spread },
    cover: { photoId: `p-${lat}-${lon}`, imageHash: `h-${lat}-${lon}`, type: "image" },
  };
}

describe("map clusters", () => {
  it("merges cells closer than a marker and keeps the others apart", () => {
    const view = viewAt({ lat: 52.5, lon: 13.4 }, 10, SIZE.height);
    const clusters = mergeCells([cell(52.5, 13.4, 3), cell(52.5001, 13.4001, 2), cell(52.6, 13.7, 1)], view);
    expect(clusters).toHaveLength(2);
    const merged = clusters.find((c) => c.count === 5);
    expect(merged?.cover?.photoId).toBe("p-52.5-13.4");
    expect(merged?.bounds.north).toBeCloseTo(52.5001, 6);
  });

  it("finds the marker under a tap", () => {
    const view = viewAt({ lat: 0, lon: 0 }, 6, SIZE.height);
    const clusters = mergeCells([cell(0, 0, 4)], view);
    const at = project({ lat: 0, lon: 0 }, 6);
    expect(hitCluster(clusters, { x: at.x + 10, y: at.y - 10 })?.count).toBe(4);
    expect(hitCluster(clusters, { x: at.x + 200, y: at.y })).toBeNull();
  });

  it("opens a single photo, zooms into a cluster that splits, and opens a spot that never does", () => {
    const view = viewAt({ lat: 10, lon: 10 }, 5, SIZE.height);
    const [single] = mergeCells([cell(10, 10, 1)], view);
    const [spread] = mergeCells([cell(10, 10, 8, 0.05)], view);
    const [stacked] = mergeCells([cell(10, 10, 8, 0)], view);
    expect(single && clusterTap(single, view, SIZE).kind).toBe("photo");
    const zoom = spread && clusterTap(spread, view, SIZE);
    expect(zoom?.kind).toBe("zoom");
    if (zoom?.kind === "zoom") expect(zoom.view.zoom).toBeGreaterThan(view.zoom);
    expect(stacked && clusterTap(stacked, view, SIZE)).toEqual({ kind: "spot", bounds: stacked?.bounds, count: 8 });
    const deepest = { ...view, zoom: MAX_MAP_ZOOM };
    expect(spread && clusterTap(spread, deepest, SIZE).kind).toBe("spot");
  });

  it("sizes cells by zoom and latitude", () => {
    const equator = cellDegrees(4, 0);
    const north = cellDegrees(4, 60);
    expect(cellDegrees(5, 0).lon).toBeCloseTo(equator.lon / 2, 10);
    expect(north.lat).toBeCloseTo(equator.lat / 2, 6);
  });

  it("shortens large counts", () => {
    expect(countLabel(7)).toBe("7");
    expect(countLabel(1000)).toBe("1k");
    expect(countLabel(1540)).toBe("1.5k");
    expect(countLabel(23456)).toBe("23k");
  });
});
