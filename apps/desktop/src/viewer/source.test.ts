import { describe, expect, it } from "vitest";
import { serverOriginalLongEdge, type OriginalFacts } from "./originalZoom";
import { isServerEntry, serverEntry, serverSource, withWholeList } from "./source";

const account = { server: "http://h:8000", userId: 3 };
const hash = `${"a".repeat(32)}3`;

describe("server entries", () => {
  it("point a photo's layers at the square thumbnail, the big thumbnail and the original", () => {
    const entry = serverEntry({ imageHash: hash, video: false, date: "2024-05-01T10:00:00Z" }, account);
    expect(isServerEntry(entry)).toBe(true);
    expect(entry.kind).toBe("image");
    expect(entry.modifiedMs).toBe(Date.parse("2024-05-01T10:00:00Z"));
    expect(entry.server).toEqual({
      imageHash: hash,
      server: "http://h:8000",
      userId: 3,
      thumb: `http://h:8000/media/square_thumbnails/${hash}`,
      screen: `http://h:8000/media/thumbnails_big/${hash}`,
      full: `http://h:8000/media/photos/${hash}`,
    });
  });

  it("give a video the still big thumbnail for both previews and the stream as its full layer", () => {
    const entry = serverEntry({ imageHash: hash, video: true, date: null }, account);
    expect(entry.kind).toBe("video");
    expect(entry.modifiedMs).toBe(0);
    expect(entry.server.thumb).toBe(entry.server.screen);
    expect(entry.server.full).toBe(`http://h:8000/media/photos/${hash}.mp4`);
  });

  it("keep their order and the index in a source", () => {
    const source = serverSource("Lisbon", [
      { imageHash: "a1", video: false, date: null },
      { imageHash: "b1", video: false, date: null },
    ], 1, account);
    expect(source.index).toBe(1);
    expect(source.files.map(f => f.server?.imageHash)).toEqual(["a1", "b1"]);
    expect(isServerEntry({ path: "C:/x.jpg", name: "x.jpg", size: 1, modifiedMs: 1, kind: "image" })).toBe(false);
  });
});

describe("zooming past the big thumbnail", () => {
  const still: OriginalFacts = {
    video: false,
    width: 6000,
    height: 4000,
    original_mime_type: "image/jpeg",
    local_orientation: 1,
    edit: null,
  };

  it("loads a drawable original by its long edge", () => {
    expect(serverOriginalLongEdge(still)).toBe(6000);
  });

  it("stays on the thumbnail for what the webview cannot draw as LibrePhotos shows it", () => {
    expect(serverOriginalLongEdge({ ...still, original_mime_type: "image/x-dcraw" })).toBeNull();
    expect(serverOriginalLongEdge({ ...still, original_mime_type: "image/heic" })).toBeNull();
    expect(serverOriginalLongEdge({ ...still, local_orientation: 6 })).toBeNull();
    expect(serverOriginalLongEdge({ ...still, video: true })).toBeNull();
    expect(serverOriginalLongEdge({ ...still, width: null })).toBeNull();
  });

  it("uses an edited photo's rendition once it is ready", () => {
    expect(serverOriginalLongEdge({ ...still, edit: { version: 1, rendition: "ready", width: 3000, height: 5000 } })).toBe(5000);
    expect(serverOriginalLongEdge({ ...still, edit: { version: 1, rendition: "pending", width: 3000, height: 5000 } })).toBeNull();
    expect(serverOriginalLongEdge({ ...still, edit: { version: 1, rendition: "none", width: 0, height: 0 } })).toBe(6000);
  });
});

describe("the whole list of a person handed to the viewer later", () => {
  const ref = (n: number) => ({ imageHash: `${"b".repeat(32)}${n}`, video: false, date: null });
  const whole = serverSource("Ann", [1, 2, 3, 4, 5].map(ref), 0, account).files;
  const opened = whole.slice(0, 3);

  it("keeps the photo on screen and adds the rest", () => {
    const next = withWholeList({ files: opened, index: 1 }, opened, whole);
    expect(next?.files).toHaveLength(5);
    expect(next?.files[next.index]?.path).toBe(opened[1]?.path);
  });

  it("leaves out a photo deleted in the viewer meanwhile", () => {
    const shown = [opened[0], opened[2]].filter(f => f !== undefined);
    const next = withWholeList({ files: shown, index: 1 }, opened, whole);
    expect(next?.files.map(f => f.path)).not.toContain(opened[1]?.path);
    expect(next?.files[next.index]?.path).toBe(opened[2]?.path);
  });

  it("changes nothing when the photo on screen is not in the whole list", () => {
    const other = serverSource("x", [ref(9)], 0, account).files;
    expect(withWholeList({ files: other, index: 0 }, other, whole)).toBeNull();
  });
});
