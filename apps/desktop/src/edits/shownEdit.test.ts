import { describe, expect, it } from "vitest";
import type { FileEntry, PictureEdit } from "../ipc";
import { linkAppWrite, ORIGINAL_RECIPE, shownEditOfRow, withShownEdits, type ShownEdits } from "./shownEdit";

const file = (edit: PictureEdit | null = null): FileEntry => ({
  path: "D:/a.jpg",
  name: "a.jpg",
  kind: "image",
  size: 10,
  modifiedMs: 5,
  sidecarMs: null,
  edit,
});
const bright: PictureEdit = { recipe: '{"version":1,"light":{"exposure":1}}', width: 4, height: 3 };
const held = (modifiedMs: number, edit: PictureEdit | null = bright): ShownEdits => new Map([["D:/a.jpg", { modifiedMs, edit }]]);

describe("the edit a photo is shown with", () => {
  it("is the saved one while the file is the one it was made for", () => {
    expect(withShownEdits([file()], held(5))[0]?.edit).toEqual(bright);
    expect(withShownEdits([file(bright)], held(6))[0]?.edit).toBeNull();
  });

  it("goes after a revert, and stays as listed until the edits are read", () => {
    expect(withShownEdits([file(bright)], new Map())[0]?.edit).toBeNull();
    expect(withShownEdits([file(bright)], null)[0]?.edit).toEqual(bright);
  });

  it("stays through the app's own writes, whichever of the file and the edit is read again first", () => {
    linkAppWrite("D:/a.jpg", 5, 7);
    linkAppWrite("D:/a.jpg", 7, 9);
    expect(withShownEdits([file()], held(9))[0]?.edit).toEqual(bright);
    expect(withShownEdits([{ ...file(), modifiedMs: 9 }], held(5))[0]?.edit).toEqual(bright);
    expect(withShownEdits([{ ...file(), modifiedMs: 11 }], held(9))[0]?.edit).toBeNull();
    expect(withShownEdits([{ ...file(), path: "D:/b.jpg" }], new Map([["D:/b.jpg", { modifiedMs: 9, edit: bright }]]))[0]?.edit).toBeNull();
  });

  it("keeps the same entry when nothing changed, so the picture is not loaded again", () => {
    const shown = file(bright);
    expect(withShownEdits([shown], held(5))[0]).toBe(shown);
  });

  it("is read from the library's row, with none for settings that change nothing", () => {
    expect(shownEditOfRow(JSON.stringify([bright.recipe, 4, 3]))).toEqual(bright);
    expect(shownEditOfRow(JSON.stringify([ORIGINAL_RECIPE, 4, 3]))).toBeNull();
    expect(shownEditOfRow(JSON.stringify(['{"version":1,"geometry":{"aspect":"16:9"}}', 4, 3]))).toBeNull();
    expect(shownEditOfRow(JSON.stringify(['{"version":1,"light":{"exposure":1},"geometry":{"aspect":"16:9"}}', 4, 3]))).not.toBeNull();
    expect(shownEditOfRow(null)).toBeNull();
  });
});
