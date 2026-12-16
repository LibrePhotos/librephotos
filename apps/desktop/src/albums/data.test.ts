import type { ApiClient } from "@librephotos/api-client/core";
import { describe, expect, it, vi } from "vitest";

vi.mock("../server/errors", () => ({ serverCall: <T,>(call: () => Promise<T>) => call() }));

const { faceFileOf, fetchAlbumCards, fetchAlbumPhotos, webPathOf } = await import("./data");

const owner = { id: 1, username: "demo", first_name: "Demo", last_name: "" };
const hash = (n: number) => `${String(n).padStart(32, "0")}1`;
const pig = (n: number, date: string, type = "image") => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, image_hash: hash(n), aspectRatio: 1, type, date });

function fakeApi(answers: Record<string, unknown>, asked: string[] = []): ApiClient {
  const get = async <T,>(endpoint: string): Promise<T> => {
    asked.push(endpoint);
    if (!(endpoint in answers)) throw new Error(`unexpected request ${endpoint}`);
    return answers[endpoint] as T;
  };
  const refuse = async () => {
    throw new Error("read only");
  };
  return {
    request: refuse,
    get,
    post: refuse,
    patch: refuse,
    delete: refuse,
    getBlob: refuse,
    resolveBaseUrl: () => "http://h:8000/api",
  };
}

describe("album cards", () => {
  it("map my albums, events, places and things with their cover", async () => {
    const api = fakeApi({
      "/albums/user/list/": {
        results: [
          {
            id: 2,
            title: "Trip",
            cover_photo: { image_hash: hash(7), video: false },
            photo_count: 16,
            owner,
            shared_to: [],
            created_on: "2026-12-07T16:32:02Z",
            favorited: false,
          },
          { id: 3, title: "Empty", cover_photo: null, photo_count: 0, owner, shared_to: [], created_on: "2026-12-07T16:32:02Z", favorited: false },
        ],
        next: null,
      },
      "/albums/auto/list/": {
        results: [{ id: 4, title: "Thursday Evening", timestamp: "2018-07-19T06:36:09Z", photos: { image_hash: hash(8), video: true }, photo_count: 2, favorited: false }],
        next: null,
      },
      "/albums/place/list/": { results: [{ id: 5, title: "Berlin", cover_photos: [], photo_count: 3, geolocation_level: 2 }], next: null },
      "/albums/thing/list/": { results: [{ id: 6, title: "beach", cover_photos: [{ image_hash: hash(9), video: false }], photo_count: 1, thing_type: null }], next: null },
    });
    expect(await fetchAlbumCards(api, "user")).toEqual([
      { kind: "user", id: 2, title: "Trip", count: 16, cover: { imageHash: hash(7), video: false }, face: null },
      { kind: "user", id: 3, title: "Empty", count: 0, cover: null, face: null },
    ]);
    expect(await fetchAlbumCards(api, "event")).toEqual([
      { kind: "event", id: 4, title: "Thursday Evening", count: 2, cover: { imageHash: hash(8), video: true }, face: null },
    ]);
    expect((await fetchAlbumCards(api, "place"))[0]?.cover).toBeNull();
    expect((await fetchAlbumCards(api, "thing"))[0]?.cover).toEqual({ imageHash: hash(9), video: false });
  });

  it("show people with faces, by their face crop", async () => {
    const api = fakeApi({
      "/persons/?page_size=1000": {
        results: [
          { name: "Ada", face_url: "/media/faces/abc1_0.jpg", face_count: 20, face_photo_url: hash(1), video: false, id: 26 },
          { name: "Nobody yet", face_url: null, face_count: 0, face_photo_url: null, id: 27 },
        ],
        next: null,
      },
    });
    expect(await fetchAlbumCards(api, "person")).toEqual([
      { kind: "person", id: 26, title: "Ada", count: 20, cover: { imageHash: hash(1), video: false }, face: "abc1_0.jpg" },
    ]);
  });

  it("read a face crop's file name from its media path", () => {
    expect(faceFileOf("/media/faces/abc1_0.jpg")).toBe("abc1_0.jpg");
    expect(faceFileOf(null)).toBeNull();
    expect(faceFileOf("/media/faces/")).toBeNull();
  });
});

describe("album photos", () => {
  it("flatten an album's date groups in order, an undated photo taking its group's date", async () => {
    const api = fakeApi({
      "/albums/user/2/": {
        id: 2,
        title: "Trip",
        owner,
        date: "2026-12-07",
        location: null,
        grouped_photos: [
          { date: "2018-01-21", location: null, items: [{ ...pig(1, "2018-01-21T20:00:00Z"), rating: 4, thumbhash: "th1" }, { ...pig(2, "", "video"), video_length: "12" }] },
          { date: null, location: null, items: [pig(3, "")] },
        ],
      },
    });
    expect(await fetchAlbumPhotos(api, "user", 2, 4)).toEqual({
      title: "Trip",
      total: 3,
      done: true,
      photos: [
        { imageHash: hash(1), video: false, date: "2018-01-21T20:00:00Z", videoMs: null, rating: 4, favorite: true, thumbhash: "th1" },
        { imageHash: hash(2), video: true, date: "2018-01-21", videoMs: 12000, rating: 0, favorite: false, thumbhash: null },
        { imageHash: hash(3), video: false, date: null, videoMs: null, rating: 0, favorite: false, thumbhash: null },
      ],
    });
  });

  it("read an event's photos with their time taken", async () => {
    const photo = (n: number) => ({
      id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      square_thumbnail: "",
      image_hash: hash(n),
      exif_timestamp: "2018-07-19T18:35:09Z",
      exif_gps_lat: null,
      exif_gps_lon: null,
      rating: 0,
      geolocation_json: {},
      public: false,
      video: n === 2,
    });
    const api = fakeApi({
      "/albums/auto/4/": {
        id: 4,
        title: "Thursday Evening",
        favorited: false,
        timestamp: "2018-07-19T06:36:09Z",
        created_on: "2026-12-07T16:32:02Z",
        gps_lat: null,
        gps_lon: null,
        people: [],
        photos: [photo(1), photo(2)],
      },
    });
    const album = await fetchAlbumPhotos(api, "event", 4, 4);
    expect(album.title).toBe("Thursday Evening");
    expect(album.photos.map(p => [p.video, p.date])).toEqual([
      [false, "2018-07-19T18:35:09Z"],
      [true, "2018-07-19T18:35:09Z"],
    ]);
  });

  it("read a person's photos day page by day page, showing each part as it comes", async () => {
    const asked: string[] = [];
    const api = fakeApi(
      {
        "/persons/23/": { name: "Arnold", face_url: null, face_count: 3, face_photo_url: null, id: 23 },
        "/days/?person=23": {
          results: [
            { id: 11, date: "2020-05-01", location: "", numberOfItems: 2 },
            { id: 12, date: "2019-05-01", location: "", numberOfItems: 1 },
          ],
        },
        "/days/11/photos/?person=23&limit=100": { items: [pig(1, "2020-05-01T10:00:00Z"), pig(2, "2020-05-01T11:00:00Z")], next: null },
        "/days/12/photos/?person=23&limit=100": { items: [pig(3, "2019-05-01T10:00:00Z")], next: null },
      },
      asked,
    );
    const parts: number[] = [];
    const album = await fetchAlbumPhotos(api, "person", 23, 4, p => parts.push(p.photos.length));
    expect(album).toMatchObject({ title: "Arnold", total: 3, done: true });
    expect(album.photos.map(p => p.imageHash)).toEqual([hash(1), hash(2), hash(3)]);
    expect(asked.filter(a => a.includes("/photos/"))).toHaveLength(2);
    expect(parts.every(n => n <= 3)).toBe(true);
  });

  it("stop reading a person's photos once the page is gone", async () => {
    const asked: string[] = [];
    const api = fakeApi(
      {
        "/persons/23/": { name: "Arnold", face_url: null, face_count: 3, face_photo_url: null, id: 23 },
        "/days/?person=23": { results: [{ id: 11, date: "2020-05-01", location: "", numberOfItems: 2 }] },
      },
      asked,
    );
    const album = await fetchAlbumPhotos(api, "person", 23, 4, () => undefined, () => false);
    expect(album.photos).toEqual([]);
    expect(asked.some(a => a.includes("/photos/"))).toBe(false);
  });
});

describe("web app paths", () => {
  it("follow the web's album routes", () => {
    expect(webPathOf("user", 2)).toBe("/album/user/2");
    expect(webPathOf("event", 4)).toBe("/album/events/4");
    expect(webPathOf("person")).toBe("/album/persons");
    expect(webPathOf("place", 5)).toBe("/album/places/5");
    expect(webPathOf("thing", 6)).toBe("/album/things/6");
  });
});
