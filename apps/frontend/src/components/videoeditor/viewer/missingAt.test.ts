import type { MovieMedia } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import { appendClips, emptyDocument } from "../document/operations";
import { buildTimeline } from "../document/timeline";
import { missingAt } from "./useMissingAtPlayhead";

const A = "4f1c2d3e-0000-4000-8000-00000000000a";
const B = "4f1c2d3e-0000-4000-8000-00000000000b";

const entry = (patch: Partial<MovieMedia> = {}): MovieMedia => ({
  image_hash: "h",
  type: "video",
  duration: 4,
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

describe("missingAt", () => {
  it("says when the clip under the playhead is gone or failed", () => {
    const media = { [A]: entry(), [B]: entry({ available: false }) };
    const document = appendClips(emptyDocument(), [
      { photoId: A, media: entry() },
      { photoId: B, media: entry() },
    ]).document;
    const timeline = buildTimeline(document);
    expect(missingAt(document, timeline, media, {}, 1)).toBe(false);
    expect(missingAt(document, timeline, media, {}, 5)).toBe(true);
    expect(missingAt(document, timeline, media, { [A]: "failed" }, 1)).toBe(true);
  });
});
