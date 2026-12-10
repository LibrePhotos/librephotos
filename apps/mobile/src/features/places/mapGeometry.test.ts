import {
  clampY,
  fitView,
  focalOffset,
  metresPerPixel,
  nearestCopyX,
  pinchAnchor,
  pinchCentre,
  project,
  snapSteps,
  toScreen,
  toWorld,
  unproject,
  viewAt,
  viewBounds,
  worldSize,
  worldTiles,
  zoomView,
} from "./mapGeometry";

const SIZE = { width: 400, height: 600 };

describe("map geometry", () => {
  it("projects and unprojects a position back to itself", () => {
    const berlin = { lat: 52.52, lon: 13.405 };
    const { x, y } = project(berlin, 12);
    const back = unproject(x, y, 12);
    expect(back.lat).toBeCloseTo(berlin.lat, 6);
    expect(back.lon).toBeCloseTo(berlin.lon, 6);
  });

  it("covers the viewport plus one tile of overscan, wrapping tile urls across the antimeridian", () => {
    const view = viewAt({ lat: 0, lon: 179.9 }, 4, SIZE.height);
    const tiles = worldTiles(view, SIZE);
    const urls = tiles.map((tile) => tile.source.uri);
    expect(urls).toContain("https://tile.openstreetmap.org/4/0/7.png");
    expect(urls).toContain("https://tile.openstreetmap.org/4/15/7.png");
    expect(new Set(tiles.map((tile) => tile.key)).size).toBe(tiles.length);
    expect(tiles.length).toBeLessThanOrEqual(5 * 6);
  });

  it("asks OSM for every map tile as LibrePhotos", () => {
    const tiles = worldTiles(viewAt({ lat: 46.5, lon: 6.6 }, 12, SIZE.height), SIZE);
    for (const tile of tiles) expect(tile.source.headers["User-Agent"]).toMatch(/^LibrePhotos-mobile\//);
  });

  it("never asks for tile rows above or below the world", () => {
    const view = { zoom: 2, x: 512, y: 0 };
    const tiles = worldTiles(view, SIZE);
    expect(tiles.every((tile) => tile.top >= 0 && tile.top < worldSize(2))).toBe(true);
  });

  it("reads the view's bounds in degrees", () => {
    const view = viewAt({ lat: 48.85, lon: 2.35 }, 10, SIZE.height);
    const bounds = viewBounds(view, SIZE);
    expect(bounds.south).toBeLessThan(48.85);
    expect(bounds.north).toBeGreaterThan(48.85);
    expect(bounds.west).toBeLessThan(2.35);
    expect(bounds.east).toBeGreaterThan(2.35);
  });

  it("fits bounds at the largest zoom that shows all of them", () => {
    const bounds = { south: 48.8, west: 2.2, north: 48.9, east: 2.5 };
    const view = fitView(bounds, SIZE, 20);
    const shown = viewBounds(view, SIZE);
    expect(shown.west).toBeLessThanOrEqual(bounds.west);
    expect(shown.east).toBeGreaterThanOrEqual(bounds.east);
    const closer = viewBounds(zoomView(view, view.zoom + 1, SIZE.height), SIZE);
    expect(closer.east - closer.west < bounds.east - bounds.west || closer.north - closer.south < bounds.north - bounds.south).toBe(true);
  });

  it("keeps the same centre when zooming by whole steps", () => {
    const view = viewAt({ lat: 40, lon: -74 }, 8, SIZE.height);
    const zoomed = zoomView(view, 10, SIZE.height);
    const centre = unproject(zoomed.x, zoomed.y, zoomed.zoom);
    expect(centre.lat).toBeCloseTo(40, 6);
    expect(centre.lon).toBeCloseTo(-74, 6);
  });

  it("converts between screen and world pixels", () => {
    const view = { zoom: 5, x: 1000, y: 2000 };
    expect(toWorld(toScreen({ x: 1234, y: 2100 }, view, SIZE), view, SIZE)).toEqual({ x: 1234, y: 2100 });
    expect(toScreen({ x: 1000, y: 2000 }, view, SIZE)).toEqual({ x: 200, y: 300 });
  });

  it("clamps the centre so the world fills the viewport vertically", () => {
    expect(clampY(0, 5, SIZE.height)).toBe(300);
    expect(clampY(1_000_000, 5, SIZE.height)).toBe(worldSize(5) - 300);
    expect(clampY(10, 1, SIZE.height)).toBe(worldSize(1) / 2);
  });

  it("picks the copy of the world nearest the view", () => {
    const view = { zoom: 2, x: 1000, y: 500 };
    expect(nearestCopyX(10, view)).toBe(10 + worldSize(2));
  });

  it("knows how many metres a pixel is", () => {
    expect(metresPerPixel(0, 0)).toBeCloseTo(156543.03, 1);
    expect(metresPerPixel(60, 1)).toBeCloseTo(156543.03 / 4, 0);
  });
});

describe("pinch around the fingers", () => {
  it("runs on the UI thread, where the pinch gesture calls it", () => {
    for (const helper of [focalOffset, pinchAnchor, pinchCentre, snapSteps]) {
      expect(helper).toHaveProperty("__workletHash");
    }
  });

  it("keeps the world point under the focal point while the scale changes", () => {
    const centre = { x: 5000, y: 3000 };
    const focal = focalOffset(320, 120, SIZE);
    expect(focal).toEqual({ x: 120, y: -180 });
    const anchor = pinchAnchor(centre, focal, 1);
    for (const scale of [0.5, 1.5, 2, 3.7]) {
      const moved = pinchCentre(anchor, focal, scale);
      expect(moved.x + focal.x / scale).toBeCloseTo(anchor.x, 9);
      expect(moved.y + focal.y / scale).toBeCloseTo(anchor.y, 9);
    }
    expect(pinchCentre(anchor, focal, 1)).toEqual(centre);
  });

  it("snaps to whole zoom steps inside the tile server's range", () => {
    expect(snapSteps(1.3, 10)).toBe(0);
    expect(snapSteps(1.5, 10)).toBe(1);
    expect(snapSteps(0.3, 10)).toBe(-2);
    expect(snapSteps(64, 17)).toBe(2);
    expect(snapSteps(1 / 64, 4)).toBe(-2);
  });
});
