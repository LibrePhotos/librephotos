import { MAX_SHIFT_SECONDS, shiftOf } from "./dateShift";

describe("shiftOf", () => {
  it("adds the units up, later as positive", () => {
    expect(shiftOf({ direction: "later", days: "1", hours: "2", minutes: "3" })).toEqual({
      kind: "shift",
      seconds: 86400 + 7200 + 180,
    });
  });

  it("turns earlier into a negative shift", () => {
    expect(shiftOf({ direction: "earlier", days: "", hours: "1", minutes: "" })).toEqual({
      kind: "shift",
      seconds: -3600,
    });
  });

  it("makes no shift of nothing, and refuses what is not a whole number", () => {
    expect(shiftOf({ direction: "later", days: "", hours: "0", minutes: "" })).toEqual({ kind: "none" });
    expect(shiftOf({ direction: "later", days: "1.5", hours: "", minutes: "" })).toEqual({ kind: "invalid" });
    expect(shiftOf({ direction: "later", days: "-1", hours: "", minutes: "" })).toEqual({ kind: "invalid" });
  });

  it("caps the whole shift at what the server takes, not each field", () => {
    const days = MAX_SHIFT_SECONDS / 86400;
    expect(shiftOf({ direction: "earlier", days: String(days), hours: "", minutes: "" })).toEqual({
      kind: "shift",
      seconds: -MAX_SHIFT_SECONDS,
    });
    expect(shiftOf({ direction: "later", days: String(days), hours: "", minutes: "1" })).toEqual({ kind: "tooFar" });
    expect(shiftOf({ direction: "later", days: "", hours: "", minutes: "60000000" })).toEqual({ kind: "tooFar" });
  });
});
