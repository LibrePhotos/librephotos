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
    md5: null,
    ...extra,
  };
}

describe("RAW and JPEG pairs", () => {
  it("shows the RAW file through the picture of the same name", () => {
    const { mains, variants } = fileVariants([row("raw", "C:\\p\\IMG_1.CR3"), row("jpg", "C:\\p\\IMG_1.JPG"), row("solo", "C:\\p\\IMG_2.CR3")]);
    expect(mains.map(m => m.id).sort()).toEqual(["jpg", "solo"]);
    expect(variants).toEqual([{ assetId: "raw", mainId: "jpg" }]);
  });

  it("pairs only the same stem in the same folder, as the server does", () => {
    expect(fileVariants([row("a", "/a/IMG_1.jpg"), row("b", "/b/IMG_1.nef")]).variants).toEqual([]);
    expect(fileVariants([row("a", "/a/img_1.jpg"), row("b", "/a/IMG_1.nef")]).variants).toEqual([]);
  });

  it("never hides a video or a second rendered picture", () => {
    const { mains, variants } = fileVariants([row("mov", "/a/IMG_1.MOV"), row("heic", "/a/IMG_1.HEIC"), row("png", "/a/IMG_2.png"), row("jpg", "/a/IMG_2.jpg")]);
    expect(variants).toEqual([]);
    expect(mains).toHaveLength(4);
  });

  it("pairs a RAW file with the first rendered picture by path", () => {
    expect(fileVariants([row("raw", "/a/IMG_1.dng"), row("png", "/a/IMG_1.png"), row("jpg", "/a/IMG_1.jpg")]).variants).toEqual([{ assetId: "raw", mainId: "jpg" }]);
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

  it("keeps a burst and its backup copy in another folder apart, and never stacks two copies of one file", () => {
    const at = (s: number) => `2020-01-01T12:00:0${s}`;
    const frames = (dir: string, prefix: string) =>
      [1, 2, 3].map(i => row(`${prefix}${i}`, `${dir}/A${i}.jpg`, { taken_at: at(i), sequence_number: i, camera_model: "Canon", md5: `m${i}` }));
    const copy = row("D2copy", "D:/Photos/A2 copy.jpg", { taken_at: at(2), sequence_number: 2, camera_model: "Canon", md5: "m2" });
    const plan = planStackLayout([...frames("D:/Photos", "D"), ...frames("E:/Backup", "E"), copy]);
    expect(plan.stacks.map(s => s.members)).toEqual([
      ["D1", "D2", "D3"],
      ["E1", "E2", "E3"],
    ]);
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
