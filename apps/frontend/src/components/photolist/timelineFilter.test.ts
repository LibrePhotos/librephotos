/**
 * What the timeline shows (#2130): the saved choice with its missing keys filled in, the requests and the
 * select-all query that carry it, and the query key that changes with it.
 */
import { describe, expect, test } from "vitest";
import {
  hidesFromTimeline,
  sameTimelineFilter,
  savedTimelineFilter,
  SHOW_EVERYTHING,
  timelineFilterKey,
  timelineFilterShows,
  timelineFilterToBulkQuery,
  timelineFilterToParams,
} from "./timelineFilter";

describe("savedTimelineFilter", () => {
  test("shows everything without a saved filter, and fills in what it leaves out", () => {
    expect(savedTimelineFilter(undefined)).toEqual(SHOW_EVERYTHING);
    expect(savedTimelineFilter({})).toEqual(SHOW_EVERYTHING);
    expect(savedTimelineFilter({ hide_screenshots: true, media: "photos" })).toEqual({
      ...SHOW_EVERYTHING,
      media: "photos",
      hide_screenshots: true,
    });
  });
});

describe("request params, select-all query and query key", () => {
  const filter = { media: "photos" as const, hide_screenshots: true, hide_documents: true, favorites: true };

  test("the date-album requests send the resolved filter", () => {
    expect(timelineFilterToParams(filter)).toEqual({
      media: "photos",
      hide_screenshots: "true",
      hide_documents: "true",
      favorite: "true",
    });
    expect(timelineFilterToParams(SHOW_EVERYTHING)).toEqual({});
    expect(timelineFilterToParams(undefined)).toEqual({});
  });

  test("select-all carries the same filter, so it never reaches hidden screenshots", () => {
    expect(timelineFilterToBulkQuery(filter)).toEqual({
      archived: false,
      media: "photos",
      hide_screenshots: true,
      hide_documents: true,
      favorite: true,
    });
  });

  test("the timeline never shows archived photos, whatever the filter (#545)", () => {
    expect(timelineFilterToBulkQuery(SHOW_EVERYTHING)).toEqual({ archived: false });
  });

  test("the query key changes with the filter and is stable for an equal one", () => {
    expect(timelineFilterKey(undefined)).toBe("none");
    expect(timelineFilterKey(SHOW_EVERYTHING)).toBe("none");
    expect(timelineFilterKey({ ...SHOW_EVERYTHING, hide_screenshots: true })).toBe("hide_screenshots=true");
    expect(timelineFilterKey({ ...filter })).toBe(timelineFilterKey(filter));
    expect(timelineFilterKey(filter)).not.toBe(timelineFilterKey({ ...filter, favorites: false }));
  });
});

describe("helpers", () => {
  test("hidesFromTimeline and sameTimelineFilter", () => {
    expect(hidesFromTimeline(SHOW_EVERYTHING)).toBe(false);
    expect(hidesFromTimeline({ ...SHOW_EVERYTHING, hide_documents: true })).toBe(true);
    expect(sameTimelineFilter(SHOW_EVERYTHING, { ...SHOW_EVERYTHING })).toBe(true);
    expect(sameTimelineFilter(SHOW_EVERYTHING, { ...SHOW_EVERYTHING, favorites: true })).toBe(false);
  });

  test("timelineFilterShows mirrors the backend filter", () => {
    const screenshot = { video: false, is_screenshot: true, is_document: false, favorite: false };
    expect(timelineFilterShows(SHOW_EVERYTHING, screenshot)).toBe(true);
    expect(timelineFilterShows({ ...SHOW_EVERYTHING, hide_screenshots: true }, screenshot)).toBe(false);
    expect(timelineFilterShows({ ...SHOW_EVERYTHING, favorites: true }, screenshot)).toBe(false);
    expect(timelineFilterShows({ ...SHOW_EVERYTHING, favorites: true }, { ...screenshot, favorite: true })).toBe(true);
    expect(timelineFilterShows({ ...SHOW_EVERYTHING, media: "videos" }, screenshot)).toBe(false);
  });
});
