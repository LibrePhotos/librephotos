import { rewindSeasonYear, rewindStillUnseen, rewindToOpen, rewindWorthShowing } from "./rewindSeason";
import { busiestMonth, pace, quietestMonth, rewindSlides } from "./slidePlan";
import { coverCollage } from "./RewindSlides";
import { Rewind } from "@librephotos/api-client";
import { rewindJson } from "@/test/memories";

describe("Rewind season", () => {
  it("runs from 20 December to 6 January, looking back on the year that ends", () => {
    expect(rewindSeasonYear(new Date(2026, 11, 19))).toBeNull();
    expect(rewindSeasonYear(new Date(2026, 11, 20))).toBe(2026);
    expect(rewindSeasonYear(new Date(2027, 0, 6))).toBe(2026);
    expect(rewindSeasonYear(new Date(2027, 0, 7))).toBeNull();
  });

  it("opens by itself once a year, when the server allows it", () => {
    const today = new Date(2026, 11, 24);
    expect(rewindToOpen({ rewind_seen_year: 2025 }, { rewind_enabled: true }, today)).toBe(2026);
    expect(rewindToOpen({ rewind_seen_year: 2026 }, { rewind_enabled: true }, today)).toBeNull();
    expect(rewindToOpen({ rewind_seen_year: 2025 }, { rewind_enabled: false }, today)).toBeNull();
    expect(rewindToOpen({ rewind_seen_year: undefined }, { rewind_enabled: true }, today)).toBeNull();
    expect(rewindStillUnseen({ rewind_seen_year: 0 }, 2026)).toBe(true);
    expect(rewindStillUnseen({ rewind_seen_year: 2026 }, 2026)).toBe(false);
  });

  it("does not open a thin year by itself", () => {
    expect(rewindWorthShowing({ photo_count: 9, video_count: 0 })).toBe(false);
    expect(rewindWorthShowing({ photo_count: 9, video_count: 1 })).toBe(true);
    expect(rewindWorthShowing(undefined)).toBe(false);
  });
});

describe("Rewind slides", () => {
  it("leaves out slides with nothing to say", () => {
    expect(rewindSlides(Rewind.parse(rewindJson()))).toEqual(["intro", "count", "people", "places", "months", "end"]);
    expect(rewindSlides(Rewind.parse(rewindJson({ people: [], place_count: 0 })))).toEqual(["intro", "count", "months", "end"]);
    expect(rewindSlides(Rewind.parse(rewindJson({ photo_count: 0, video_count: 0 })))).toEqual(["intro", "end"]);
  });

  it("finds the busiest and quietest month and the pace", () => {
    expect(busiestMonth([1, 5, 5, 2])).toBe(1);
    expect(quietestMonth([3, 1, 1, 2])).toBe(1);
    expect(pace(730, 2025)).toEqual({ count: 2, per: "day" });
    expect(pace(60, 2025)).toEqual({ count: 1, per: "week" });
    expect(pace(24, 2025)).toEqual({ count: 2, per: "month" });
    expect(pace(5, 2025)).toBeNull();
  });
});

describe("coverCollage", () => {
  it("fills whole rows so no slot stays empty", () => {
    expect(coverCollage([1, 2, 3, 4, 5, 6, 7])).toEqual({ photos: [1, 2, 3, 4, 5, 6], columns: 3 });
    expect(coverCollage([1, 2, 3, 4, 5])).toEqual({ photos: [1, 2, 3, 4], columns: 2 });
    expect(coverCollage([1, 2, 3])).toEqual({ photos: [1, 2, 3], columns: 3 });
    expect(coverCollage([])).toEqual({ photos: [], columns: 1 });
  });
});
