import type { MovieClip } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { NOTHING } from "../editor/selection";
import { cutNumbers, panelFits, toolsFor } from "./tools";

const photo: MovieClip = { id: "a", photo_id: "p", kind: "photo", duration: 3, fit: "fit", dissolve: 0 };

describe("phone tools", () => {
  it("edit or remove a selected dissolve", () => {
    expect(toolsFor({ kind: "cut", clipId: "a" }, undefined).map(tool => tool.id)).toEqual([
      "cutDuration",
      "removeDissolve",
    ]);
  });

  it("close a panel that no longer fits the selection", () => {
    expect(panelFits("titleEdit", { kind: "title", id: "t" }, undefined)).toBe(true);
    expect(panelFits("titleEdit", NOTHING, undefined)).toBe(false);
    expect(panelFits("ratio", NOTHING, undefined)).toBe(true);
    expect(panelFits("duration", { kind: "clips", ids: ["a"] }, photo)).toBe(true);
    expect(panelFits("cutDuration", { kind: "clips", ids: ["a"] }, photo)).toBe(false);
  });

  it("offer only removal for a missing clip", () => {
    expect(toolsFor({ kind: "clips", ids: ["a"] }, photo, true).map(tool => tool.id)).toEqual(["delete"]);
    expect(panelFits("duration", { kind: "clips", ids: ["a"] }, photo, true)).toBe(false);
  });

  it("name the cut a clip's dissolve changes", () => {
    const clips = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(cutNumbers(clips, "b")).toEqual({ first: 2, second: 3 });
    expect(cutNumbers(clips, "c")).toBeNull();
    expect(cutNumbers(clips, "x")).toBeNull();
  });
});
