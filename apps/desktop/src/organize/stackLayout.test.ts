import type { StackCandidate } from "@librephotos/local-db";
import { describe, expect, it } from "vitest";
import { fileVariants, planStackLayout, spliceStack } from "./stackLayout";

function row(id: string, uri: string, extra: Partial<StackCandidate> = {}): StackCandidate {
  return {
    id,
    uri,
    type: /\.(cr3|nef|dng|arw)$/i.test(uri) ? "raw" : /\.(mp4|mov)$/i.test(uri) ? "video" : "image",
    created_at: 0,
    taken_at: null,
    subsec: null,
    camera_model: null,
    serial_number: null,
    image_number: null,
    burst_mode: null,
    continuous_drive: null,
    sequence_number: null,
    added_at: 0,
    ...extra,
  };
}

describe("RAW and JPEG pairs", () => {
  it("makes the image the main file and the RAW its variant", () => {
    const { mains, variants } = fileVariants([row("raw", "C:\\p\\IMG_1.CR3"), row("jpg", "C:\\p\\img_1.JPG"), row("solo", "C:\\p\\IMG_2.CR3")]);
    expect(mains.map(m => m.id).sort()).toEqual(["jpg", "solo"]);
    expect(variants).toEqual([{ assetId: "raw", mainId: "jpg" }]);
  });

  it("keeps the same name in two folders apart", () => {
    expect(fileVariants([row("a", "/a/IMG_1.jpg"), row("b", "/b/IMG_1.nef")]).variants).toEqual([]);
  });

  it("prefers an image over a video of the same name", () => {
    expect(fileVariants([row("v", "/a/IMG_1.mov"), row("i", "/a/IMG_1.heic")]).variants).toEqual([{ assetId: "v", mainId: "i" }]);
  });
});

describe("planStackLayout", () => {
  it("stacks the main files of a burst and names the middle frame primary", () => {
    const at = (s: number) => `2020-01-01T12:00:0${s}`;
    const plan = planStackLayout([
      row("a", "/p/a.jpg", { taken_at: at(0), burst_mode: 1, camera_model: "X" }),
      row("araw", "/p/a.dng", { taken_at: at(0), burst_mode: 1, camera_model: "X" }),
      row("b", "/p/b.jpg", { taken_at: at(1), burst_mode: 1, camera_model: "X" }),
      row("c", "/p/c.jpg", { taken_at: at(2), burst_mode: 1, camera_model: "X" }),
    ]);
    expect(plan.variants).toEqual([{ assetId: "araw", mainId: "a" }]);
    expect(plan.stacks).toEqual([{ id: "burst:a", kind: "burst", primaryId: "b", members: ["a", "b", "c"] }]);
  });

  it("is stable for the same rows", () => {
    const rows = [row("x", "/p/IMG_1_BURST1.jpg"), row("y", "/p/IMG_1_BURST2.jpg")];
    expect(planStackLayout(rows)).toEqual(planStackLayout([...rows].reverse()));
  });
});

describe("spliceStack", () => {
  const f = (path: string) => ({ path });
  it("puts the members where the stack tile was and opens on it", () => {
    expect(spliceStack([f("1"), f("b"), f("3")], 1, [f("a"), f("b"), f("c")])).toEqual({
      files: [f("1"), f("a"), f("b"), f("c"), f("3")],
      index: 2,
    });
  });
  it("does not show a member twice", () => {
    expect(spliceStack([f("a"), f("b")], 1, [f("a"), f("b")]).files).toEqual([f("a"), f("b")]);
  });
});
