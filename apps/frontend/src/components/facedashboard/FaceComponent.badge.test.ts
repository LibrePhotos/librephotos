import { describe, expect, it } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { bottomButtonsWidth } from "./FaceActions";
import { badgeCrowdsButtons } from "./FaceComponent";

const ANNA: CompletePersonFace = { id: 1, name: "Anna", kind: "USER", face_count: 1, faces: [] };
const CLUSTER: CompletePersonFace = { id: 2, name: "Unknown 001", kind: "CLUSTER", face_count: 1, faces: [] };

describe("the buttons in a face's bottom-right corner", () => {
  it("are the two answers of a suggestion, 28px each with 6px between them", () => {
    expect(bottomButtonsWidth("inferred", ANNA, false)).toBe(62);
  });

  it("are one answer where there is only one", () => {
    expect(bottomButtonsWidth("inferred", CLUSTER, false)).toBe(28);
    expect(bottomButtonsWidth("labeled", ANNA, false)).toBe(28);
    expect(bottomButtonsWidth("deleted", ANNA, false)).toBe(28);
  });

  it("are the smaller tag button on Not recognised yet, and none while selecting", () => {
    expect(bottomButtonsWidth("unknown", CLUSTER, false)).toBe(24);
    expect(bottomButtonsWidth("inferred", ANNA, true)).toBe(0);
    expect(bottomButtonsWidth("inferred", undefined, false)).toBe(0);
  });
});

describe("the video time on a face", () => {
  it("keeps its time next to a single button on a desktop face", () => {
    expect(badgeCrowdsButtons("0:09", 112, 28)).toBe(false);
    expect(badgeCrowdsButtons("12:34", 112, 28)).toBe(false);
  });

  it("keeps its time next to the tag button on a phone face", () => {
    expect(badgeCrowdsButtons("0:09", 85, 24)).toBe(false);
  });

  it("shows only its play mark under the buttons when its time would touch them", () => {
    expect(badgeCrowdsButtons("0:09", 112, 62)).toBe(true);
    expect(badgeCrowdsButtons("12:34", 85, 24)).toBe(true);
  });

  it("keeps its time when no button is shown", () => {
    expect(badgeCrowdsButtons("1:02:03", 85, 0)).toBe(false);
  });
});
