import { describe, expect, it } from "vitest";
import * as endpoints from "../endpoints";
import { MovieDuplicate } from "../schemas";
import { defined } from "./defined";
import { fakeServer } from "./harness";

const API = "https://demo.example.com/api";
const MOVIE_ID = "4f1c2d3e-0000-4000-8000-000000000002";
const COPY_ID = "4f1c2d3e-0000-4000-8000-000000000003";

const copy = {
  id: COPY_ID,
  title: "Summer again",
  aspect: "9:16",
  duration: 0,
  clip_count: 0,
  covers: [],
  version: 1,
  updated_at: "2026-12-17T09:30:00Z",
  export: { state: "none", progress: 0, photo_id: null, image_hash: null, error: null, job_id: null, version: null },
  document: { version: 1, aspect: "9:16", clips: [], titles: [], music: { volume: 0.5, start: 1, fade_out: false } },
  media: {},
  music_file: { name: "song.m4a", duration: 6 },
};

describe("movie endpoints", () => {
  it("duplicates a movie in one request", async () => {
    const { client, requests } = fakeServer(copy, 201);
    expect(await endpoints.duplicateMovie(client, MOVIE_ID, { title: "Summer again" })).toEqual(copy);
    expect(requests).toHaveLength(1);
    expect(defined(requests[0])).toEqual({
      url: `${API}/movies/${MOVIE_ID}/duplicate/`,
      method: "POST",
      body: { title: "Summer again" },
    });
  });

  it("duplicates without a title", async () => {
    const { client, requests } = fakeServer(copy, 201);
    await endpoints.duplicateMovie(client, MOVIE_ID);
    expect(defined(requests[0]).body).toEqual({});
  });

  it.each([
    ["an empty title", { title: "" }],
    ["a title over 200 characters", { title: "x".repeat(201) }],
  ])("refuses %s", (_what, body) => {
    expect(MovieDuplicate.safeParse(body).success).toBe(false);
  });
});
