import { describe, expect, it } from "vitest";
import type { CompletePersonFace } from "../../api_client/faces/types";
import { faceItemId, faceLightboxItems, isFaceItem, nextFaceItem, placeInGroup } from "./faceLightboxItems";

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

  it("holds a video on its face's second, with the name of a named person only (#2762)", () => {
    expect(items[0]?.videoStart).toEqual({ seconds: 42, name: "Anna", hold: true });
    expect(items[1]?.videoStart).toBeUndefined();
    expect(items[4]?.videoStart).toEqual({ seconds: 80, hold: true });
  });

  it("knows a face from a later frame is on a video before the photo's details are in", () => {
    expect(items.map(item => item.type)).toEqual(["video", undefined, undefined, undefined, "video"]);
  });

  it("says where a face is in its own group", () => {
    expect(items.map(item => placeInGroup(item))).toEqual([
      { current: 1, total: 3 },
      { current: 2, total: 3 },
      { current: 3, total: 3 },
      { current: 1, total: 2 },
      { current: 2, total: 2 },
    ]);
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

describe("the face the lightbox moves on to after an answer", () => {
  const items = faceLightboxItems([anna, cluster]);
  const none: ReadonlySet<number> = new Set();
  const nextId = (answered: string, pending: ReadonlySet<number> = none) => nextFaceItem(items, answered, pending)?.id;

  it("is the next face of the same group", () => {
    expect(nextId("face:10")).toBe("face:11");
  });

  it("passes over a face whose page has not loaded, into the next group", () => {
    expect(nextId("face:11")).toBe("face:12");
  });

  it("passes over a face that is already being answered", () => {
    expect(nextId("face:10", new Set([11, 12]))).toBe("face:20");
  });

  it("goes back to the nearest earlier face at the end of the list", () => {
    expect(nextId("face:20")).toBe("face:12");
    expect(nextId("face:20", new Set([12]))).toBe("face:11");
  });

  it("is none when every other face is answered or not loaded, or the face is not listed", () => {
    expect(nextId("face:20", new Set([10, 11, 12]))).toBeUndefined();
    expect(nextId("face:99")).toBeUndefined();
  });
});
