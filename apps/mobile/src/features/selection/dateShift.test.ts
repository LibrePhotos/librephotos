import { shiftSeconds } from "./dateShift";

describe("shiftSeconds", () => {
  it("adds the units up, later as positive", () => {
    expect(shiftSeconds({ direction: "later", days: "1", hours: "2", minutes: "3" })).toBe(86400 + 7200 + 180);
  });

  it("turns earlier into a negative shift", () => {
    expect(shiftSeconds({ direction: "earlier", days: "", hours: "1", minutes: "" })).toBe(-3600);
  });

  it("makes no shift of nothing, of text or of too much", () => {
    expect(shiftSeconds({ direction: "later", days: "", hours: "0", minutes: "" })).toBeNull();
    expect(shiftSeconds({ direction: "later", days: "1.5", hours: "", minutes: "" })).toBeNull();
    expect(shiftSeconds({ direction: "later", days: "-1", hours: "", minutes: "" })).toBeNull();
    expect(shiftSeconds({ direction: "later", days: "36501", hours: "", minutes: "" })).toBeNull();
  });
});
