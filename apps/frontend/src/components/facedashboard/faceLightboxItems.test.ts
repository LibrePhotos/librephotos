import { describe, expect, it } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { faceItemId, faceLightboxItems, isFaceItem } from "./faceLightboxItems";

const anna: CompletePersonFace = {
  id: 1,
  name: "Anna",
  kind: "USER",
  face_count: 3,
  faces: [
    { id: 10, photo: "video", photo_image_hash: "videohash", video_time: 42 },
    { id: 11, photo: "group", photo_image_hash: "grouphash", video_time: null },
    { id: 2, isTemp: true, person: 1 },
  ],
};
const cluster: CompletePersonFace = {
  id: 2,
  name: "Unknown 001",
  kind: "CLUSTER",
  face_count: 2,
  faces: [
    { id: 12, photo: "group", photo_image_hash: "grouphash", video_time: null },
    { id: 20, photo: "video", photo_image_hash: "videohash", video_time: 80 },
  ],
};

describe("the lightbox list of the faces page (#3265)", () => {
  const items = faceLightboxItems([anna, cluster]);

  it("has one entry per face, also for two faces on one photo", () => {
    expect(items.map(item => item.id)).toEqual(["face:10", "face:11", "placeholder:1:2", "face:12", "face:20"]);
    expect(items.map(item => item.image_hash)).toEqual(["videohash", "grouphash", "", "grouphash", "videohash"]);
  });

  it("keeps each face with the group it is shown in", () => {
    expect(items.map(item => [item.face.id, item.group.name])).toEqual([
      [10, "Anna"],
      [11, "Anna"],
      [2, "Anna"],
      [12, "Unknown 001"],
      [20, "Unknown 001"],
    ]);
  });

  it("starts a video at its face, with the name of a named person only (#2762)", () => {
    expect(items[0]?.videoStart).toEqual({ seconds: 42, name: "Anna" });
    expect(items[1]?.videoStart).toBeUndefined();
    expect(items[4]?.videoStart).toEqual({ seconds: 80 });
  });

  it("marks a face of a page not loaded yet, under an id no loaded face can have", () => {
    expect(items[2]?.isTemp).toBe(true);
    expect(items[2]?.id).not.toBe(faceItemId(2));
    expect(items[0]?.id).toBe(faceItemId(10));
  });

  it("tells its own entries from other lightbox entries", () => {
    expect(items.every(isFaceItem)).toBe(true);
    expect(isFaceItem({ id: "abc", image_hash: "abc" })).toBe(false);
  });
});
