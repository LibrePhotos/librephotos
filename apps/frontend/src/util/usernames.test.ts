import { describe, expect, it } from "vitest";
import { foldedUsername, sameUsername } from "./usernames";

describe("foldedUsername", () => {
  it("folds case and compatibility characters", () => {
    expect(sameUsername("Anna", "anna")).toBe(true);
    expect(sameUsername("ANNA", "Anna")).toBe(true);
    expect(foldedUsername("ﬃ")).toBe("ffi");
    expect(sameUsername("Anna", "ann")).toBe(false);
  });

  it("does not normalize a name past the length the server folds", () => {
    const mark = "ﬃ";
    expect(foldedUsername(`${"A".repeat(151)}${mark}`)).toBe(`${"a".repeat(151)}${mark}`);
  });
});
