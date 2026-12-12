import { describe, expect, it } from "vitest";
import { byTitle, localAlbumOf, titleTaken } from "./localAlbumModel";

const row = {
  id: 3,
  title: "Trip",
  created_at: 1,
  modified_at: 2,
  photo_count: 4,
  cover_asset_id: null,
  cover_id: "C:\\p\\b.CR3",
  cover_uri: "C:\\p\\b.CR3",
  cover_type: "raw",
  cover_modified_at: 99,
};

describe("albums on this computer", () => {
  it("compares titles trimmed and case-insensitively, leaving the album being renamed out", () => {
    const albums = [
      { id: 1, title: "Ärger" },
      { id: 2, title: "Trip" },
    ];
    expect(titleTaken("  äRGER ", albums)).toBe(true);
    expect(titleTaken("trip", albums, 2)).toBe(false);
    expect(titleTaken("trips", albums)).toBe(false);
  });

  it("sorts titles the way people read them", () => {
    const sorted = byTitle([{ title: "Zoo" }, { title: "Ärger" }, { title: "album 10" }, { title: "Album 9" }], "de");
    expect(sorted.map(a => a.title)).toEqual(["Album 9", "album 10", "Ärger", "Zoo"]);
  });

  it("turns a row into a card with its cover file", () => {
    expect(localAlbumOf(row)).toEqual({
      id: 3,
      title: "Trip",
      count: 4,
      coverId: "C:\\p\\b.CR3",
      chosenCover: null,
      cover: { path: "C:\\p\\b.CR3", name: "b.CR3", size: 0, modifiedMs: 99, kind: "raw" },
    });
    expect(localAlbumOf({ ...row, cover_uri: null, cover_id: null }).cover).toBeNull();
  });
});
