import { describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { groupName } from "./groupName";

describe("groupName", () => {
  it.each([
    [{ name: "Anna", kind: "USER" }, "Anna"],
    [{ name: "Unknown 007", kind: "CLUSTER" }, "Unnamed person 7"],
    [{ name: "Unknown 002", kind: "UNKNOWN" }, "Unnamed person 2"],
    [{ name: "Unknown - Other", kind: "Unknown - Other" }, "Not recognised yet"],
    [{ name: "Agent 007", kind: "USER" }, "Agent 007"],
  ])("calls %o %s", (group, shown) => {
    expect(groupName(i18n.t, group)).toBe(shown);
  });
});
