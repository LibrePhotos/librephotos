import type { DuplicatePhoto, PhotoStackDetail } from "@librephotos/api-client";
import { fileName, initialKeep } from "./duplicateChoice";
import { manualStackMembers, mapLimited } from "./stackLookup";

const photo = (id: string, over: Partial<DuplicatePhoto> = {}): DuplicatePhoto => ({
  id,
  image_hash: `h-${id}`,
  thumbnail_url: null,
  thumbnail_big_url: null,
  width: 100,
  height: 100,
  size: 1000,
  exif_timestamp: null,
  camera: null,
  file_path: null,
  file_type: null,
  is_kept: false,
  ...over,
});

const stack = (id: string, type: PhotoStackDetail["type"]): PhotoStackDetail => ({
  id,
  type,
  type_display: type,
  photo_count: 2,
  is_primary: false,
  photos: [],
});

describe("initialKeep", () => {
  it("starts from the kept photo, then the suggestion, then the largest", () => {
    const photos = [photo("a", { width: 4000, height: 3000 }), photo("b"), photo("c", { is_kept: true })];
    expect(initialKeep({ photos, suggested_photo_hash: "h-b" })).toBe("c");
    expect(initialKeep({ photos: photos.slice(0, 2), suggested_photo_hash: "h-b" })).toBe("b");
    expect(initialKeep({ photos: photos.slice(0, 2), suggested_photo_hash: null })).toBe("a");
    expect(initialKeep({ photos: [photo("x", { size: 1 }), photo("y", { size: 9 })], suggested_photo_hash: null })).toBe("y");
    expect(initialKeep({ photos: [], suggested_photo_hash: null })).toBeNull();
  });

  it("names a file by the last part of its path", () => {
    expect(fileName("/photos/2024/IMG_1.JPG")).toBe("IMG_1.JPG");
    expect(fileName("C:\\photos\\IMG_2.JPG")).toBe("IMG_2.JPG");
    expect(fileName(null)).toBeNull();
  });
});

describe("manualStackMembers", () => {
  it("groups the selected photos by the manual stacks they are in", () => {
    const members = manualStackMembers([
      { image_hash: "a", stacks: [stack("s1", "manual"), stack("b1", "burst")] },
      { image_hash: "b", stacks: [stack("s1", "manual")] },
      { image_hash: "c", stacks: [stack("s2", "manual")] },
      { image_hash: "d", stacks: null },
    ]);
    expect([...members.entries()]).toEqual([
      ["s1", ["a", "b"]],
      ["s2", ["c"]],
    ]);
  });
});

describe("mapLimited", () => {
  it("keeps the order and never runs more than the limit at once", async () => {
    let running = 0;
    let most = 0;
    const result = await mapLimited([1, 2, 3, 4, 5], 2, async (n) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5 - n));
      running -= 1;
      return n * 10;
    });
    expect(result).toEqual([10, 20, 30, 40, 50]);
    expect(most).toBe(2);
  });
});
