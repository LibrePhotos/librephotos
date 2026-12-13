import { describe, expect, it } from "vitest";
import { t } from "../i18n";
import { countSearchFilters, filtersKey, localFilterOf, searchChips, serverFiltersOf, SEARCH_FILTER_KEYS, type SearchFilters } from "./searchModel";
import {
  exposureTimeError,
  RANGE_FIELDS,
  formatExposureTime,
  parseExposureTime,
  parseRangeEnd,
  parseRangeNumber,
  presetLabel,
  rangeChipLabel,
  rangeInputError,
  rangeOf,
  type RangeField,
} from "./searchRanges";

const field = (id: RangeField["id"]): RangeField => {
  const found = RANGE_FIELDS.find(f => f.id === id);
  if (!found) throw new Error(id);
  return found;
};

const exposure: SearchFilters = {
  make: "FUJIFILM",
  camera: "X-T5",
  lens: "XF23mmF1.4 R LM WR",
  iso: { min: 3200 },
  aperture: { max: 2.8 },
  focal: { min: 20, max: 30 },
  focal35: { min: 24, max: 70 },
  shutter: { max: 1 / 500 },
  hasLocation: false,
  extension: "raf",
};

describe("exposure filters", () => {
  it("lists the web's ranges in its order, with its labels", () => {
    expect(RANGE_FIELDS.map(f => t(f.label))).toEqual(["ISO", "Aperture", "Focal length", "35 mm equivalent", "Shutter speed"]);
  });

  it("reads exposure times as the web does", () => {
    expect(parseExposureTime("1/250")).toBe(1 / 250);
    expect(parseExposureTime("2 s")).toBe(2);
    expect(parseExposureTime("0,5")).toBe(0.5);
    expect(parseExposureTime("fast")).toBeUndefined();
    expect(parseExposureTime("0")).toBeUndefined();
    expect(formatExposureTime(1 / 250, "en")).toBe("1/250");
    expect(formatExposureTime(2, "en")).toBe("2 s");
  });

  it("reads range ends: empty is no end, whole numbers only where the server wants them", () => {
    expect(parseRangeNumber("", true)).toBeUndefined();
    expect(parseRangeNumber("3200", true)).toBe(3200);
    expect(parseRangeNumber("2.8", true)).toBeNull();
    expect(parseRangeNumber("2,8", false)).toBe(2.8);
    expect(parseRangeNumber("-1", false)).toBeNull();
    expect(parseRangeNumber("abc", false)).toBeNull();
  });

  it("takes the unit people type with a number, and grouped whole numbers", () => {
    expect(parseRangeEnd(field("aperture"), "f/2.8")).toBe(2.8);
    expect(parseRangeEnd(field("aperture"), "F/4")).toBe(4);
    expect(parseRangeEnd(field("aperture"), " f/ 2,8 ")).toBe(2.8);
    expect(parseRangeEnd(field("aperture"), "f2.8")).toBe(2.8);
    expect(parseRangeEnd(field("aperture"), "ƒ/2.8")).toBe(2.8);
    expect(parseRangeEnd(field("focal"), "1,200 mm")).toBe(1.2);
    expect(parseRangeEnd(field("focal"), "35 mm")).toBe(35);
    expect(parseRangeEnd(field("focal"), "24.5MM")).toBe(24.5);
    expect(parseRangeEnd(field("focal35"), "50 mm")).toBe(50);
    expect(parseRangeEnd(field("iso"), "1,600")).toBe(1600);
    expect(parseRangeEnd(field("iso"), "1.600")).toBe(1600);
    expect(parseRangeEnd(field("iso"), "12 800")).toBe(12800);
    expect(parseRangeEnd(field("iso"), "1,6")).toBeNull();
    expect(parseRangeEnd(field("iso"), "f/400")).toBeNull();
    expect(parseRangeEnd(field("aperture"), "35 mm")).toBeNull();
    expect(parseRangeEnd(field("shutter"), "1/250")).toBe(1 / 250);
    expect(parseRangeEnd(field("shutter"), "soon")).toBeNull();
    expect(parseRangeEnd(field("focal"), " ")).toBeUndefined();
  });

  it("says what a field takes when it is not a number", () => {
    expect(rangeInputError(field("aperture"))).toBe("A number like 2.8");
    expect(rangeInputError(field("iso"))).toBe("A number like 400");
    expect(rangeInputError(field("focal"))).toBe("A number like 35");
    expect(rangeInputError(field("shutter"))).toBe(exposureTimeError());
  });

  it("words the presets and chips as the web does", () => {
    expect(field("iso").presets.map(p => presetLabel(field("iso"), p, "en"))).toEqual(["Up to 400", "400 to 1,600", "1,600 to 6,400", "6,400 or more"]);
    expect(field("shutter").presets.map(p => presetLabel(field("shutter"), p, "en"))).toEqual(["1/500 s or faster", "1/500–1/60 s", "1/60–1 s", "1 s or longer"]);
    expect(rangeChipLabel(field("iso"), { min: 3200 }, "en")).toBe("ISO 3,200 or more");
    expect(rangeChipLabel(field("aperture"), { max: 2.8 }, "en")).toBe("Aperture up to f/2.8");
    expect(rangeChipLabel(field("focal"), { min: 23, max: 23 }, "en")).toBe("Focal length 23 mm");
    expect(rangeChipLabel(field("focal35"), { min: 24, max: 70 }, "en")).toBe("35 mm equivalent 24 mm to 70 mm");
    expect(rangeChipLabel(field("shutter"), { max: 1 / 500 }, "en")).toBe("Shutter speed 1/500 s or faster");
    expect(rangeChipLabel(field("shutter"), { min: 1 / 60, max: 1 }, "en")).toBe("Shutter speed 1/60–1 s");
    expect(rangeChipLabel(field("shutter"), { min: 2 }, "en")).toBe("Shutter speed 2 s or longer");
    expect(rangeChipLabel(field("iso"), {}, "en")).toBeNull();
  });

  it("makes no range of two empty ends", () => {
    expect(rangeOf(undefined, undefined)).toBeUndefined();
    expect(rangeOf(1, undefined)).toEqual({ min: 1 });
  });
});

describe("the new filters on both sides", () => {
  it("counts one per chip", () => {
    expect(countSearchFilters(exposure)).toBe(10);
    expect(countSearchFilters({ iso: {} })).toBe(0);
  });

  it("sends the server its own parameters", () => {
    expect(serverFiltersOf(exposure, 4)).toMatchObject({
      make: "FUJIFILM",
      camera: "X-T5",
      lens: "XF23mmF1.4 R LM WR",
      iso_min: 3200,
      iso_max: undefined,
      aperture_max: 2.8,
      focal_min: 20,
      focal_max: 30,
      focal35_min: 24,
      focal35_max: 70,
      shutter_max: 1 / 500,
      has_location: false,
      extension: "raf",
    });
    expect(serverFiltersOf({}, 4)).not.toHaveProperty("iso_min");
  });

  it("asks this computer the same", () => {
    expect(localFilterOf(exposure)).toMatchObject({
      make: "FUJIFILM",
      lens: "XF23mmF1.4 R LM WR",
      iso: { min: 3200 },
      shutter: { max: 1 / 500 },
      hasLocation: false,
      extension: "raf",
    });
  });

  it("searches again when any filter changes", () => {
    const base = filtersKey({});
    const changed: SearchFilters[] = [
      { rating: 2 },
      { takenAfter: "2024-01-01" },
      { takenBefore: "2024-01-01" },
      { make: "Canon" },
      { camera: "R5" },
      { lens: "RF" },
      { iso: { min: 1 } },
      { aperture: { max: 2 } },
      { focal: { min: 1 } },
      { focal35: { max: 1 } },
      { shutter: { min: 1 } },
      { hasLocation: true },
      { fileType: "raw" },
      { extension: "jpg" },
      { people: [{ id: 1, name: "A", face: null }] },
      { folder: "x" },
      { place: { country: "Switzerland", town: "Zermatt" } },
      { area: { south: 47, west: 10, north: 49, east: 13 } },
      { thing: "beach" },
    ];
    expect(changed.flatMap(f => Object.keys(f)).sort()).toEqual([...SEARCH_FILTER_KEYS].sort());
    for (const f of changed) expect(filtersKey(f)).not.toBe(base);
    expect(filtersKey({ iso: { max: 2, min: 1 } })).toBe(filtersKey({ iso: { min: 1, max: 2 } }));
    expect(filtersKey({ hasLocation: true })).not.toBe(filtersKey({ hasLocation: false }));
  });

  it("shows the web's chips in its order, each removing its filter", () => {
    const chips = searchChips(exposure, "en");
    expect(chips.map(c => c.label)).toEqual([
      "Maker: FUJIFILM",
      "Camera: X-T5",
      "Lens: XF23mmF1.4 R LM WR",
      "ISO 3,200 or more",
      "Aperture up to f/2.8",
      "Focal length 20 mm to 30 mm",
      "35 mm equivalent 24 mm to 70 mm",
      "Shutter speed 1/500 s or faster",
      "No location",
      ".raf files",
    ]);
    for (const chip of chips) expect(countSearchFilters(chip.remove(exposure))).toBe(9);
    expect(searchChips({ hasLocation: true })[0]?.label).toBe("Has location");
  });
});
