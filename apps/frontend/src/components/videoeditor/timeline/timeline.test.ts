import { describe, expect, it } from "vitest";
import { appendClips, emptyDocument, setDissolve } from "../document/operations";
import { buildTimeline } from "../document/timeline";
import { formatLength, formatPosition } from "./format";
import { clampPps, clipBoxes, insertionIndex, sliderToZoom, visibleIndexes, zoomToSlider } from "./geometry";

const VIDEO = "4f1c2d3e-0000-4000-8000-000000000002";
const video = {
  photoId: VIDEO,
  media: {
    image_hash: "h",
    type: "video" as const,
    duration: 4,
    width: 1920,
    height: 1080,
    has_audio: true,
    playback_type: null,
    thumbnail_version: 1,
    trim_start: null,
    trim_end: null,
    available: true,
  },
};

describe("timeline geometry", () => {
  it("lays clips end to end and gives a dissolve half to each side", () => {
    const document = appendClips(emptyDocument(), [video, video, video]).document;
    expect(clipBoxes(buildTimeline(document), 10, 16)).toEqual([
      { left: 16, width: 40 },
      { left: 56, width: 40 },
      { left: 96, width: 40 },
    ]);
    const [first] = document.clips;
    if (first === undefined) throw new Error("no clip");
    const [one, two] = clipBoxes(buildTimeline(setDissolve(document, first.id, 1)), 10, 0);
    expect((one?.left ?? 0) + (one?.width ?? 0)).toBe(two?.left);
    expect(two?.left).toBe(35);
  });

  it("finds the drop slot from the pointer, ignoring the dragged clip", () => {
    const boxes = [
      { left: 0, width: 100 },
      { left: 100, width: 100 },
      { left: 200, width: 100 },
    ];
    expect(insertionIndex(boxes, 40, -1)).toBe(0);
    expect(insertionIndex(boxes, 160, -1)).toBe(2);
    expect(insertionIndex(boxes, 290, 0)).toBe(2);
    expect(visibleIndexes(boxes, 150, 210)).toEqual([1, 3]);
  });

  it("keeps zoom in range and round-trips the slider", () => {
    expect(clampPps(0)).toBe(0.5);
    expect(clampPps(10_000)).toBe(600);
    expect(sliderToZoom(zoomToSlider(40))).toBeCloseTo(40, 5);
  });

  it("formats a position as m:ss.hh and a length as m:ss, like the trim editor", () => {
    expect(formatPosition(4.74)).toBe("0:04.74");
    expect(formatPosition(65.5)).toBe("1:05.50");
    expect(formatPosition(13 + 9 / 30)).toBe("0:13.30");
    expect(formatPosition(3725.5)).toBe("1:02:05.50");
    expect(formatLength(65.25)).toBe("1:05");
    expect(formatLength(7.4)).toBe("0:07");
  });
});
