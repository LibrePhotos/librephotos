import type { ProcessingStatus } from "@librephotos/api-client";
import { beforeAll, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import { finishedWork } from "./finishedWork";

const status = (remaining: Record<string, number>): ProcessingStatus => ({
  photo_count: 8,
  stages: Object.entries(remaining).map(([key, left]) => ({
    key,
    remaining: left,
    unmatched: 0,
    running_job: null,
    last_run: null,
  })),
});
const text = (remaining: Record<string, number>) => finishedWork(status(remaining), i18n.t, "en");

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

describe("finishedWork", () => {
  it("claims only the reading when everything else is switched off", () => {
    expect(text({ thumbnails: 0, search: 0 })).toBe("LibrePhotos has read all your photos.");
  });

  it("names what is switched on", () => {
    expect(text({ thumbnails: 0, things: 0, places: 0, face_detection: 1, text: 0, captions: 0 })).toBe(
      "LibrePhotos has read all your photos. It also looked for people, places, things, and written text in them. " +
        "It wrote a sentence about your photos."
    );
  });

  it("leaves out what did not work for any photo", () => {
    expect(text({ face_detection: 8, places: 0, captions: 8 })).toBe(
      "LibrePhotos has read all your photos. It also looked for places in them."
    );
  });
});
