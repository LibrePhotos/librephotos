import { tagCoverHashes, withFallbackCovers } from "./tagCovers";

describe("tag covers", () => {
  it("takes each tag's first cover photo from the tag list", () => {
    const covers = tagCoverHashes([
      { id: 1, cover_photos: [{ image_hash: "a" }, { image_hash: "b" }] },
      { id: 2, cover_photos: [] },
    ]);
    expect(covers.get(1)).toBe("a");
    expect(covers.has(2)).toBe(false);
  });

  it("fills only the cards the mirror has no cover for", () => {
    const covers = new Map([[1, "online"], [2, "online2"]]);
    const items = withFallbackCovers(
      [
        { id: 1, coverHash: null },
        { id: 2, coverHash: "mirror" },
        { id: 3, coverHash: null },
      ],
      covers
    );
    expect(items.map((i) => i.coverHash)).toEqual(["online", "mirror", null]);
  });
});
