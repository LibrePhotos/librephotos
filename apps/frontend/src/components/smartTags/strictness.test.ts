import { describe, expect, it } from "vitest";
import { STRICTNESS, strictnessOf } from "./strictness";

describe("strictnessOf", () => {
  it("names each level's own threshold", () => {
    for (const level of STRICTNESS) expect(strictnessOf(level.threshold)).toBe(level.key);
  });

  it("names the closest level for a threshold set elsewhere", () => {
    expect(strictnessOf(0.99)).toBe("strict");
    expect(strictnessOf(0.5)).toBe("loose");
  });
});
