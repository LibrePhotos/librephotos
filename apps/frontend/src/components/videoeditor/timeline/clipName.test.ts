import { Settings } from "luxon";
import { describe, expect, it } from "vitest";
import { clipName, mediaMissing } from "./clipName";

Settings.defaultLocale = "en-US";

describe("clip names", () => {
  it("use the file name without its ending", () => {
    expect(clipName({ name: "Sea day", taken_at: "2026-07-04T10:30:00Z" })).toBe("Sea day");
  });

  it("fall back to the capture date, else to nothing", () => {
    expect(clipName({ name: "", taken_at: "2026-07-04T10:30:00Z" })).toBe("Jul 4, 2026");
    expect(clipName({ name: "", taken_at: null })).toBeNull();
    expect(clipName(undefined)).toBeNull();
  });

  it("call a clip missing when its photo is gone or unavailable", () => {
    expect(mediaMissing(undefined)).toBe(true);
    expect(mediaMissing({ available: false })).toBe(true);
    expect(mediaMissing({ available: true })).toBe(false);
  });
});
