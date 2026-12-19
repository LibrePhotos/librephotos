import { ApiError, type MovieMedia, type MovieMediaMap } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { defined } from "../../../util/defined.test-utils";
import { appendClips, emptyDocument, setDissolve } from "../document/operations";
import { buildTimeline } from "../document/timeline";
import { missingClipNumbers, problemOf } from "../export/exportErrors";
import { toolsFor } from "../phone/tools";
import { clipAt, cutTimes, deleteSelection, duplicateClips, neighbourCut } from "./commands";
import { clipsSelection, extendSelection, NOTHING, selectedClipIds, validSelection } from "./selection";

const VIDEO = "4f1c2d3e-0000-4000-8000-000000000002";
const PHOTO = "4f1c2d3e-0000-4000-8000-000000000001";

const media = (patch: Partial<MovieMedia> = {}): MovieMedia => ({
  image_hash: "h",
  type: "video",
  duration: 10,
  width: 1920,
  height: 1080,
  has_audio: true,
  playback_type: null,
  thumbnail_version: 1,
  trim_start: null,
  trim_end: null,
  available: true,
  ...patch,
});

function movie() {
  return appendClips(emptyDocument(), [
    { photoId: VIDEO, media: media() },
    { photoId: PHOTO, media: media({ type: "image", duration: null }) },
    { photoId: VIDEO, media: media({ trim_start: 2, trim_end: 6 }) },
  ]).document;
}

function ids(document: ReturnType<typeof movie>): [string, string, string] {
  const [a, b, c] = document.clips.map(clip => clip.id);
  if (a === undefined || b === undefined || c === undefined) throw new Error("three clips");
  return [a, b, c];
}

describe("selection", () => {
  it("replaces, toggles and selects a range in timeline order", () => {
    const document = movie();
    const [a, b, c] = ids(document);
    const one = extendSelection(document, NOTHING, c, "replace");
    expect(selectedClipIds(extendSelection(document, one, a, "range"))).toEqual([a, b, c]);
    expect(selectedClipIds(extendSelection(document, clipsSelection([a, b]), a, "toggle"))).toEqual([b]);
  });

  it("drops clips that an undo removed", () => {
    const document = movie();
    const gone = clipsSelection(["nope"]);
    expect(validSelection(document, gone)).toEqual(NOTHING);
    const [a] = ids(document);
    expect(selectedClipIds(validSelection(document, clipsSelection([a, "nope"])))).toEqual([a]);
  });
});

describe("commands", () => {
  it("deletes the selected clips and closes the gap", () => {
    const document = movie();
    const [a, , c] = ids(document);
    const edit = deleteSelection(document, clipsSelection([a, c]));
    expect(edit.document.clips).toHaveLength(1);
    expect(edit.selection).toEqual(NOTHING);
  });

  it("deleting a cut removes only its dissolve", () => {
    const [a] = ids(movie());
    const document = setDissolve(movie(), a, 0.5);
    const first = defined(document.clips[0]);
    const edit = deleteSelection(document, { kind: "cut", clipId: first.id });
    expect(edit.document.clips[0]?.dissolve).toBe(0);
    expect(edit.document.clips).toHaveLength(3);
  });

  it("duplicates after the selection with fresh ids and selects the copies", () => {
    const document = movie();
    const [a] = ids(document);
    const edit = duplicateClips(document, clipsSelection([a]));
    expect(edit.document.clips).toHaveLength(4);
    const copy = defined(edit.document.clips[1]);
    expect(copy.id).not.toBe(a);
    expect(copy.photo_id).toBe(VIDEO);
    expect(selectedClipIds(edit.selection)).toEqual([copy.id]);
  });

  it("jumps between cuts and finds the clip under the playhead", () => {
    const document = movie();
    const timeline = buildTimeline(document);
    expect(cutTimes(timeline)).toEqual([0, 10, 13, 17]);
    expect(neighbourCut(timeline, 11, 1)).toBe(13);
    expect(neighbourCut(timeline, 11, -1)).toBe(10);
    expect(clipAt(document, 11.5)?.kind).toBe("photo");
  });
});

describe("export problems", () => {
  const document = movie();
  const map: MovieMediaMap = { [VIDEO]: media(), [PHOTO]: media({ type: "image", available: false }) };

  it("names missing clips by their number in the timeline", () => {
    expect(missingClipNumbers(document, map)).toEqual([2]);
    const error = new ApiError(400, "/api/movies/1/export/", "clips missing", {
      errors: [{ code: "clips_missing", clip_ids: defined(document.clips[2]).id }],
    });
    expect(problemOf(error, document, map)).toEqual({ kind: "missing", numbers: [3] });
  });

  it("treats a network error as a failure to retry", () => {
    expect(problemOf(new TypeError("offline"), document, map)).toEqual({
      kind: "failed",
      code: "network",
      reason: null,
    });
  });
});

describe("phone tools", () => {
  it("shows tools for what is selected", () => {
    const document = movie();
    const video = defined(document.clips[0]);
    const photo = defined(document.clips[1]);
    expect(toolsFor(NOTHING, undefined).map(tool => tool.id)).toEqual(["add", "text", "music", "ratio"]);
    expect(toolsFor(clipsSelection([video.id]), video).map(tool => tool.id)).toContain("speed");
    const photoTools = toolsFor(clipsSelection([photo.id]), photo).map(tool => tool.id);
    expect(photoTools).toContain("duration");
    expect(photoTools).not.toContain("speed");
    expect(toolsFor({ kind: "music" }, undefined).map(tool => tool.id)).toEqual([
      "musicVolume",
      "fadeOut",
      "replace",
      "remove",
    ]);
  });
});
