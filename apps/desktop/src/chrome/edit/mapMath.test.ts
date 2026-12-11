import { describe, expect, it } from "vitest";
import { clampZoom, panBy, parseCoordinates, pointAt, project, screenOf, tilesFor, unproject, wrapLon } from "./mapMath";

describe("mapMath", () => {
  it("projects and unprojects the same spot", () => {
    const spot = { lat: 52.52, lon: 13.405 };
    const back = unproject(project(spot, 12), 12);
    expect(back.lat).toBeCloseTo(spot.lat, 6);
    expect(back.lon).toBeCloseTo(spot.lon, 6);
  });

  it("puts the centre in the middle of the view and a click there back on it", () => {
    const center = { lat: 48.1, lon: 11.5 };
    const view = { w: 400, h: 300 };
    expect(screenOf(center, center, 10, view)).toEqual({ x: 200, y: 150 });
    const at = pointAt(center, 10, view, { x: 200, y: 150 });
    expect(at.lat).toBeCloseTo(center.lat, 6);
    expect(at.lon).toBeCloseTo(center.lon, 6);
  });

  it("pans the map with the pointer", () => {
    const center = { lat: 0, lon: 0 };
    const moved = panBy(center, 2, 100, 0);
    expect(moved.lon).toBeLessThan(0);
    expect(moved.lat).toBeCloseTo(0, 6);
  });

  it("covers the view with tiles and wraps around the date line", () => {
    const tiles = tilesFor({ lat: 0, lon: 179.9 }, 2, { w: 600, h: 300 });
    expect(tiles.length).toBeGreaterThan(0);
    for (const t of tiles) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x).toBeLessThan(4);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeLessThan(4);
    }
    expect(new Set(tiles.map(t => t.key)).size).toBe(tiles.length);
  });

  it("keeps the zoom and longitude in range", () => {
    expect(clampZoom(0)).toBe(1);
    expect(clampZoom(40)).toBe(18);
    expect(wrapLon(190)).toBeCloseTo(-170);
    expect(wrapLon(-190)).toBeCloseTo(170);
  });

  it("reads pasted coordinates", () => {
    expect(parseCoordinates("52.52, 13.405")).toEqual({ lat: 52.52, lon: 13.405 });
    expect(parseCoordinates("-33.9 151.2")).toEqual({ lat: -33.9, lon: 151.2 });
    expect(parseCoordinates("91, 0")).toBeNull();
    expect(parseCoordinates("Berlin")).toBeNull();
    expect(parseCoordinates("52.52,13.405")).toEqual({ lat: 52.52, lon: 13.405 });
    expect(parseCoordinates("52.52 , 13.405")).toEqual({ lat: 52.52, lon: 13.405 });
  });

  it("reads decimal commas when a space or semicolon separates the numbers", () => {
    expect(parseCoordinates("48,137 11,575")).toEqual({ lat: 48.137, lon: 11.575 });
    expect(parseCoordinates("48,137; 11,575")).toEqual({ lat: 48.137, lon: 11.575 });
    expect(parseCoordinates("48,137, 11,575")).toEqual({ lat: 48.137, lon: 11.575 });
    expect(parseCoordinates("-33,9;151,2")).toEqual({ lat: -33.9, lon: 151.2 });
  });

  it("does not guess at a lone pair with a comma and no decimal point", () => {
    expect(parseCoordinates("48,5")).toBeNull();
    expect(parseCoordinates("48,5 11")).toEqual({ lat: 48.5, lon: 11 });
  });
});
