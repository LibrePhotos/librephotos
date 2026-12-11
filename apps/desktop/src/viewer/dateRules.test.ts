import { describe, expect, it } from "vitest";
import { ruleName, utcOffsetText, wallClockText } from "./dateRules";

describe("dateRules", () => {
  it("writes the offset the rule read", () => {
    expect(utcOffsetText(120)).toBe("UTC+02:00");
    expect(utcOffsetText(-330)).toBe("UTC-05:30");
    expect(utcOffsetText(0)).toBe("UTC+00:00");
  });

  it("names an unnamed rule by its place", () => {
    expect(ruleName({ name: "" }, 2)).toBe("Rule 3");
    expect(ruleName({ name: "EXIF date" }, 0)).toBe("EXIF date");
  });

  it("shows the wall clock time and keeps text it cannot read", () => {
    expect(wallClockText("2024-05-01T10:20:30+02:00")).toContain("2024");
    expect(wallClockText("garbage")).toBe("garbage");
  });
});
