import { describe, expect, it } from "vitest";
import { addedText, byTitle, localAlbumOf, oneAtATime, titleTaken } from "./localAlbumModel";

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
  cover_edit: null,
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
      cover: { path: "C:\\p\\b.CR3", name: "b.CR3", size: 0, edit: null, modifiedMs: 99, kind: "raw" },
    });
    expect(localAlbumOf({ ...row, cover_uri: null, cover_id: null }).cover).toBeNull();
  });

  it("says what an add did with the photos that were already in the album or left the library", () => {
    const base = { title: "Trip", requested: 4, created: false };
    expect(addedText({ ...base, added: 4, inAlbum: 4 })).toEqual({ text: "Added 4 photos to Trip", error: false });
    expect(addedText({ ...base, added: 1, inAlbum: 3 })).toEqual({
      text: "Added 1 of 4 photos to Trip, 2 already in it, 1 no longer in the library",
      error: false,
    });
    expect(addedText({ ...base, added: 0, inAlbum: 4 })).toEqual({ text: "Added 0 of 4 photos to Trip, 4 already in it", error: false });
    expect(addedText({ ...base, created: true, added: 3, inAlbum: 3 })).toEqual({
      text: "Added 3 photos to the new album Trip, 1 no longer in the library",
      error: false,
    });
    expect(addedText({ ...base, created: false, added: 0, inAlbum: 0 })).toEqual({
      text: "Nothing was added to Trip: the photos are no longer in your library",
      error: true,
    });
  });

  it("runs one load at a time and one more for everything asked meanwhile", async () => {
    const started: (() => void)[] = [];
    let runs = 0;
    const load = oneAtATime(
      () =>
        new Promise<number>(resolve => {
          const n = ++runs;
          started.push(() => resolve(n));
        }),
    );
    const first = load();
    const second = load();
    const third = load();
    expect(runs).toBe(1);
    started[0]?.();
    expect(await first).toBe(1);
    await Promise.resolve();
    await new Promise(r => setTimeout(r, 0));
    expect(runs).toBe(2);
    started[1]?.();
    expect([await second, await third]).toEqual([2, 2]);
  });
});
