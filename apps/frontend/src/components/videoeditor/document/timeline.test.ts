import { MovieDocument } from "@librephotos/api-client";
import { describe, expect, it } from "vitest";
import goldens from "../../../../../backend/api/movies/testdata/timeline_goldens.json";
import { buildTimeline, clipIndexAt, frameAt, layersAt, sampleAt, sourceTime, titlesAt } from "./timeline";

const close = (actual: readonly number[], expected: readonly number[]) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index] ?? NaN, 9));
};

describe("timeline goldens", () => {
  it.each(goldens.cases.map(entry => [entry.name, entry] as const))("%s", (_name, entry) => {
    const timeline = buildTimeline(MovieDocument.parse(entry.document));
    close(timeline.lengths, entry.lengths);
    close(timeline.mixes, entry.mixes);
    close(timeline.begins, entry.begins);
    expect(timeline.total).toBeCloseTo(entry.total, 9);
    expect(frameAt(timeline.total)).toBe(entry.frames);
    expect(sampleAt(timeline.total, goldens.sample_rate)).toBe(entry.samples);
    expect(
      timeline.begins.map((begin, index) => [frameAt(begin), frameAt(begin + (timeline.lengths[index] ?? 0))])
    ).toEqual(entry.clip_frames);
    expect(timeline.titles.map(span => span.titleId)).toEqual(entry.titles.map(span => span.id));
    close(
      timeline.titles.flatMap(span => [span.start, span.end]),
      entry.titles.flatMap(span => [span.start, span.end])
    );
  });
});

const doc = MovieDocument.parse({
  version: 1,
  aspect: "16:9",
  clips: [
    {
      id: "a",
      photo_id: "4f1c2d3e-0000-4000-8000-000000000001",
      kind: "video",
      start: 2,
      end: 6,
      speed: 2,
      volume: 1,
      fit: "fit",
      dissolve: 0.5,
    },
    { id: "b", photo_id: "4f1c2d3e-0000-4000-8000-000000000001", kind: "photo", duration: 3, fit: "fill", dissolve: 0 },
  ],
  titles: [{ id: "t", clip_id: "b", offset: 1, duration: 1, text: "Hi", size: "small", position: "top" }],
  music: null,
});

describe("timeline queries", () => {
  const timeline = buildTimeline(doc);

  it("finds the clip at a time, the later one inside a dissolve", () => {
    expect(timeline.begins).toEqual([0, 1.5]);
    expect(clipIndexAt(timeline, 0)).toBe(0);
    expect(clipIndexAt(timeline, 1.6)).toBe(1);
    expect(clipIndexAt(timeline, 99)).toBe(1);
    expect(clipIndexAt(buildTimeline({ ...doc, clips: [], titles: [] }), 0)).toBe(-1);
  });

  it("mixes two layers linearly during a dissolve", () => {
    expect(layersAt(timeline, 1)).toEqual([{ index: 0, local: 1, opacity: 1, weight: 1 }]);
    const [under, over] = layersAt(timeline, 1.75);
    expect(under).toMatchObject({ index: 0, local: 1.75, weight: 0.5 });
    expect(over).toMatchObject({ index: 1, local: 0.25, opacity: 0.5, weight: 0.5 });
    expect(layersAt(timeline, 3)).toHaveLength(1);
  });

  it("maps a local time to the source by speed and lists titles shown", () => {
    const [video] = doc.clips;
    expect(video && sourceTime(video, 1)).toBe(4);
    expect(titlesAt(timeline, 2.6).map(span => span.titleId)).toEqual(["t"]);
    expect(titlesAt(timeline, 3.5)).toEqual([]);
  });
});
