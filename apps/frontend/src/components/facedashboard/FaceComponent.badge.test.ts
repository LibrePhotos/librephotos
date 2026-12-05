import { describe, expect, it } from "vitest";
import { badgeCrowdsButtons } from "./FaceComponent";

describe("the video time on a face", () => {
  it("keeps its time next to the answer buttons on a desktop face", () => {
    expect(badgeCrowdsButtons("0:09", 112)).toBe(false);
  });

  it("shows only its play mark under the buttons when a long time would touch them", () => {
    expect(badgeCrowdsButtons("12:34", 112)).toBe(true);
    expect(badgeCrowdsButtons("0:09", 86)).toBe(true);
  });
});
