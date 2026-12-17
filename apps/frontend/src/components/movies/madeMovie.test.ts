import { Settings } from "luxon";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { editedOn, madeMovie, movieFileName } from "./madeMovie";

const exported = (
  state: "done" | "running" | "failed",
  photoId: string | null = "p1",
  imageHash: string | null = "h1"
) => ({
  state,
  progress: 100,
  photo_id: photoId,
  image_hash: imageHash,
  error: null,
  job_id: null,
  version: 3,
});

describe("madeMovie", () => {
  it("is the finished video of a made movie, saved under the movie's name", () => {
    const made = madeMovie({ title: "Sea day: part 1/2", export: exported("done") });
    expect(made?.photoId).toBe("p1");
    expect(made?.file).toMatchObject({ name: "Sea day part 1 2.mp4", video: true });
    expect(made?.file.url).toMatch(/\/media\/photos\/h1\.mp4$/);
  });

  it("is nothing while the movie is made, after a failure or without its video", () => {
    expect(madeMovie({ title: "a", export: exported("running") })).toBeNull();
    expect(madeMovie({ title: "a", export: exported("failed") })).toBeNull();
    expect(madeMovie({ title: "a", export: exported("done", null, null) })).toBeNull();
  });

  it("names a movie without a usable title", () => {
    expect(movieFileName(" ?? ")).toBe("movie.mp4");
  });
});

describe("editedOn", () => {
  const locale = Settings.defaultLocale;
  beforeAll(() => {
    Settings.defaultLocale = "en-US";
  });
  afterAll(() => {
    Settings.defaultLocale = locale;
  });

  it("writes the day of the last change", () => {
    expect(editedOn("2026-12-14T10:00:00Z")).toBe("Dec 14, 2026");
    expect(editedOn("soon")).toBeNull();
  });
});
