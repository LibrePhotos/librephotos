import { Settings } from "luxon";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseInstant } from "../../util/dateUtils";
import { byCaptureTime, defaultMovieTitle } from "./movieDraft";

const today = () => parseInstant("2026-12-17T10:00:00Z");

describe("byCaptureTime", () => {
  it("orders by capture time, keeps the picked order on a tie and puts undated photos last", () => {
    const sources = [
      { id: "c", date: "2026-07-03T10:00:00Z" },
      { id: "x", date: null },
      { id: "a", date: "2026-07-01T10:00:00Z" },
      { id: "b", date: "2026-07-01T10:00:00Z" },
    ];
    expect(byCaptureTime(sources).map(source => source.id)).toEqual(["a", "b", "c", "x"]);
  });
});

describe("defaultMovieTitle", () => {
  const originalLocale = Settings.defaultLocale;
  beforeAll(() => {
    Settings.defaultLocale = "en-US";
  });
  afterAll(() => {
    Settings.defaultLocale = originalLocale;
  });

  it("names one day by its date", () => {
    const title = defaultMovieTitle(
      [
        { id: "a", date: "2026-07-01T09:00:00Z" },
        { id: "b", date: "2026-07-01T18:00:00Z" },
      ],
      today()
    );
    expect(title).toBe("July 1, 2026");
  });

  it("names one month by its month", () => {
    const title = defaultMovieTitle(
      [
        { id: "a", date: "2026-07-01T09:00:00Z" },
        { id: "b", date: "2026-07-20T09:00:00Z" },
      ],
      today()
    );
    expect(title).toBe("July 2026");
  });

  it("names a span of months", () => {
    const title = defaultMovieTitle(
      [
        { id: "a", date: "2026-06-01T09:00:00Z" },
        { id: "b", date: "2026-08-20T09:00:00Z" },
      ],
      today()
    );
    expect(title).toBe("June – August 2026");
  });

  it("falls back to today without dates", () => {
    expect(defaultMovieTitle([{ id: "a" }], today())).toBe("December 17, 2026");
  });
});
