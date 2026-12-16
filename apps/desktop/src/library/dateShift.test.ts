import { describe, expect, it } from "vitest";
import { NO_SHIFT, describeDuration, setTakenAt, shiftSeconds, shiftTakenAt, wallClockIso, wallClockMs } from "./dateShift";

describe("date shift", () => {
  it("adds up the amount, negative for earlier", () => {
    expect(shiftSeconds({ ...NO_SHIFT, days: 1, hours: 2, minutes: 3, seconds: 4 })).toBe(-(86400 + 7200 + 180 + 4));
    expect(shiftSeconds({ ...NO_SHIFT, direction: "later", hours: 1 })).toBe(3600);
    expect(shiftSeconds({ ...NO_SHIFT, direction: "later", hours: -3 })).toBe(0);
  });

  it("describes a duration in words", () => {
    expect(describeDuration(-3600)).toBe("1 hour");
    expect(describeDuration(90061)).toBe("1 day, 1 hour, 1 minute, 1 second");
    expect(describeDuration(7320)).toBe("2 hours, 2 minutes");
  });

  it("shifts a wall-clock date across days, months and years without a time zone", () => {
    expect(shiftTakenAt("2023-12-31T23:30:00", 3600)).toBe("2024-01-01T00:30:00");
    expect(shiftTakenAt("2024-03-31T02:30:00", -86400)).toBe("2024-03-30T02:30:00");
    expect(shiftTakenAt("2020-02-29 10:00", 0)).toBe("2020-02-29T10:00:00");
    expect(shiftTakenAt("not a date", 60)).toBeNull();
    expect(shiftTakenAt("0001-01-01T00:00:00", -1)).toBeNull();
  });

  it("reads and writes wall-clock milliseconds as UTC", () => {
    const ms = wallClockMs("2021-06-01T12:34:56");
    expect(ms).toBe(Date.UTC(2021, 5, 1, 12, 34, 56));
    expect(wallClockIso(ms ?? 0)).toBe("2021-06-01T12:34:56");
  });

  it("sets a day and a whole time, refusing impossible ones", () => {
    expect(setTakenAt("2022-05-04", "07:08")).toBe("2022-05-04T07:08:00");
    expect(setTakenAt("2022-05-04", "07:08:09")).toBe("2022-05-04T07:08:09");
    expect(setTakenAt("2022-02-30", "07:08")).toBeNull();
    expect(setTakenAt("", "07:08")).toBeNull();
    expect(setTakenAt("2022-05-04", "7:8")).toBeNull();
  });
});
