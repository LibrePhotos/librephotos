import type { LocalEventTitleParts } from "@librephotos/local-db";
import { describe, expect, it } from "vitest";
import { formatEventDaySpan, formatEventTitle } from "./eventTitle";

function parts(overrides: Partial<LocalEventTitleParts>): LocalEventTitleParts {
  return { weekday: null, time_of_day: null, span_days: 0, weekend: false, people: [], places: [], date: "2022-01-03", ...overrides };
}

const ENGLISH: ReadonlyArray<readonly [Partial<LocalEventTitleParts>, string]> = [
  [{ weekday: 1, time_of_day: "morning" }, "Monday Morning"],
  [{ weekday: 7 }, "Sunday"],
  [{ weekday: 1, time_of_day: "early_morning" }, "Monday Early Morning"],
  [{ weekday: 4, time_of_day: "afternoon" }, "Thursday Afternoon"],
  [{ weekday: 6, time_of_day: "evening" }, "Saturday Evening"],
  [{ weekday: 1, span_days: 3 }, "3 days"],
  [{ weekday: 1, span_days: 2, time_of_day: "evening" }, "Monday Evening"],
  [{ weekday: 6, span_days: 8, weekend: true }, "Weekend"],
  [{ weekday: 3, time_of_day: "afternoon", people: ["Anna"], places: ["Berlin"] }, "Wednesday Afternoon with Anna in Berlin"],
  [{ weekday: 1, span_days: 4, people: ["A", "B"], places: ["C", "D"] }, "4 days with A and B in C and D"],
  [{ weekday: 1, time_of_day: "morning", places: ["Berlin", "Paris"] }, "Monday Morning in Berlin and Paris"],
  [{ weekday: 6, weekend: true, places: ["Paris"] }, "Weekend in Paris"],
  [{ weekday: 1, places: ["Paris"] }, "Monday in Paris"],
  [{}, "Album from 2022-01-03"],
];

describe("formatEventTitle", () => {
  it.each(ENGLISH)("words %j as the server's title", (overrides, expected) => {
    expect(formatEventTitle(parts(overrides), "en")).toBe(expected);
  });

  it("names days and lists in the format locale", () => {
    expect(formatEventTitle(parts({ weekday: 1, places: ["Rom", "Latium"] }), "de-DE")).toBe("Montag in Rom und Latium");
  });
});

describe("formatEventDaySpan", () => {
  it("shows one day for an event within a day and a range otherwise", () => {
    const day = Date.UTC(2022, 0, 3, 8);
    expect(formatEventDaySpan(day, day + 3_600_000, "en-US")).toBe("Jan 3, 2022");
    expect(formatEventDaySpan(day, Date.UTC(2022, 0, 5, 20), "en-US").replace(/\s+/gu, " ")).toBe("Jan 3 – 5, 2022");
  });
});
