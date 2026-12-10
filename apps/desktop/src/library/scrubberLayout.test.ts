import { describe, expect, it } from "vitest";
import { THUMB_HEIGHT, labelAt, markersFor, placePoints, pointOfDay, scrollToY, thumbTop, yToScroll } from "./scrubberLayout";

const DAY_MS = 86_400_000;
const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY_MS;

describe("scrubber", () => {
  it("maps scroll positions and scrubber heights both ways", () => {
    expect(scrollToY(500, 200, 1000)).toBe(100);
    expect(scrollToY(5000, 200, 1000)).toBe(200);
    expect(yToScroll(100, 200, 1000)).toBe(500);
    expect(scrollToY(10, 200, 0)).toBe(0);
  });

  it("marks years when there are ten or more", () => {
    const points = Array.from({ length: 12 }, (_, i) => pointOfDay(`d${i}`, i * 1000, day(2014 - i, 6, 1)));
    const markers = markersFor(placePoints(points, 600, 12_000));
    expect(markers.map(m => m.label)).toEqual(["2014", "2013", "2012", "2011", "2010", "2009", "2008", "2007", "2006", "2005", "2004", "2003"]);
  });

  it("marks months within a few years and drops markers that would overlap", () => {
    const points = Array.from({ length: 12 }, (_, i) => pointOfDay(`d${i}`, i * 100, day(2024, 12 - i, 1)));
    const markers = markersFor(placePoints(points, 600, 1200));
    const december = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 11, 1)));
    expect(markers[0]?.label).toBe(december);
    expect(markers.length).toBe(12);
    const tight = markersFor(placePoints(points, 100, 1200));
    expect(tight.length).toBeLessThan(12);
  });

  it("uses the day labels when everything is in one month", () => {
    const points = Array.from({ length: 12 }, (_, i) => pointOfDay(`Day ${i}`, i * 100, day(2024, 3, 20 - i)));
    expect(markersFor(placePoints(points, 1200, 1200))[0]?.label).toBe("Day 0");
  });

  it("labels a point on the track with the day above it", () => {
    const placed = placePoints([pointOfDay("A", 0, null), pointOfDay("B", 500, null), pointOfDay("C", 900, null)], 100, 1000);
    expect(labelAt(placed, 0)).toBe("A");
    expect(labelAt(placed, 49)).toBe("A");
    expect(labelAt(placed, 50)).toBe("B");
    expect(labelAt(placed, 100)).toBe("C");
  });

  it("keeps the thumb inside the track", () => {
    expect(thumbTop(0, 300)).toBe(0);
    expect(thumbTop(300, 300)).toBe(300 - THUMB_HEIGHT);
    expect(thumbTop(150, 300)).toBe(150 - THUMB_HEIGHT / 2);
  });
});
