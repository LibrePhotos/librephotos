import { describe, expect, it } from "vitest";
import * as endpoints from "../endpoints";
import { photoKeys } from "../hooks/queryKeys";
import { videoUrl } from "../media";
import { Photo, PhotoTrimUpdate } from "../schemas";
import { defined } from "./defined";
import { fakeServer } from "./harness";

const API = "https://demo.example.com/api";
const PHOTO_ID = "4f1c2d3e-0000-4000-8000-000000000001";

const trim = {
  photo_id: PHOTO_ID,
  start: 2.0,
  end: 9.5,
  exact: false,
  duration: 14.2,
  version: 3,
  rendition: "pending",
  updated_at: "2026-12-17T09:30:00Z",
};

describe("photo trim endpoints", () => {
  it("reads a video's trim by the photo's id", async () => {
    const { client, requests } = fakeServer(trim);
    expect(await endpoints.fetchPhotoTrim(client, PHOTO_ID)).toEqual(trim);
    expect(defined(requests[0])).toEqual({ url: `${API}/photos/${PHOTO_ID}/trim/`, method: "GET", body: undefined });
  });

  it("reads a video never trimmed", async () => {
    const never = { ...trim, start: null, end: null, version: 0, rendition: "none", updated_at: null };
    const { client } = fakeServer(never);
    expect(await endpoints.fetchPhotoTrim(client, PHOTO_ID)).toEqual(never);
  });

  it("saves a trim with PUT", async () => {
    const { client, requests } = fakeServer(trim);
    const body = PhotoTrimUpdate.parse({ start: 2.5, end: 9.5, exact: true, base_version: 2 });
    expect(await endpoints.savePhotoTrim(client, PHOTO_ID, body)).toEqual(trim);
    expect(defined(requests[0])).toEqual({ url: `${API}/photos/${PHOTO_ID}/trim/`, method: "PUT", body });
  });

  it("reverts a trim with DELETE", async () => {
    const { client, requests } = fakeServer(null);
    await expect(endpoints.deletePhotoTrim(client, PHOTO_ID)).resolves.toBeUndefined();
    expect(defined(requests[0])).toMatchObject({ url: `${API}/photos/${PHOTO_ID}/trim/`, method: "DELETE" });
  });

  it.each([
    ["an end before the start", { start: 5, end: 4 }],
    ["a trim under 0.1 s", { start: 2, end: 2.05 }],
    ["a negative start", { start: -1, end: 3 }],
  ])("rejects %s", (_what, body) => {
    expect(PhotoTrimUpdate.safeParse(body).success).toBe(false);
  });

  it("keys the trim apart from the edit", () => {
    expect(photoKeys.trim(PHOTO_ID)).not.toEqual(photoKeys.edit(PHOTO_ID));
  });

  it("asks for the whole video with untrimmed", () => {
    expect(videoUrl("https://demo.example.com", "abc")).toBe("https://demo.example.com/media/photos/abc.mp4");
    expect(videoUrl("https://demo.example.com", "abc", { untrimmed: true })).toBe(
      "https://demo.example.com/media/photos/abc.mp4?untrimmed=1"
    );
  });

  it("takes a photo's trim summary", () => {
    expect(Photo.shape.trim.parse({ start: 2, end: 9.5, exact: false })).toEqual({ start: 2, end: 9.5, exact: false });
    expect(Photo.shape.trim.parse(null)).toBeNull();
  });
});
