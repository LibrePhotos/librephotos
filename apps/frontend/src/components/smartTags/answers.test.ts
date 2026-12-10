import { describe, expect, it } from "vitest";
import { nextAnswer, reviewOf } from "./answers";

describe("nextAnswer", () => {
  it("cycles from no answer through yes and no back to no answer", () => {
    expect(nextAnswer(undefined)).toBe("yes");
    expect(nextAnswer("yes")).toBe("no");
    expect(nextAnswer("no")).toBeUndefined();
  });
});

describe("reviewOf", () => {
  it("splits the answers into confirmed and rejected photos", () => {
    expect(reviewOf({ a: "yes", b: "no", c: "yes" })).toEqual({ confirmed: ["a", "c"], rejected: ["b"] });
  });

  it("sends nothing for no answers", () => {
    expect(reviewOf({})).toEqual({ confirmed: [], rejected: [] });
  });
});
