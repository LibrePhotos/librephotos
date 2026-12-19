/**
 * @jest-environment node
 */
import { createTestDb, type TestDb } from "../testing";
import { filterCounts, filterPhotos } from "../queries/filters";
import { userAlbums, userAlbumPhotos, autoAlbums } from "../queries/albums";
import { people } from "../queries/people";
import { remotePhoto, seedRemotePhotos } from "../fixtures";
import { upsertAutoAlbums, upsertPersons, upsertUserAlbums } from "../writers";

const D = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

describe("flag filters", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "fav1", timestamp: D(2024, 1, 5), rating: 5, isFavorite: true }),
      remotePhoto({ id: "fav2", timestamp: D(2024, 1, 4), rating: 4, isFavorite: true }),
      remotePhoto({ id: "plain", timestamp: D(2024, 1, 3), rating: 0 }),
      remotePhoto({ id: "vid", timestamp: D(2024, 1, 2), type: "video" }),
      remotePhoto({ id: "hid", timestamp: D(2024, 1, 6), hidden: true }),
      remotePhoto({ id: "trash", timestamp: D(2024, 1, 7), inTrashcan: true }),
      remotePhoto({ id: "nots", timestamp: null, addedOn: D(2024, 1, 8) }),
      remotePhoto({ id: "recent", timestamp: D(2020, 1, 1), addedOn: D(2024, 6, 1) }),
    ]);
  });
  afterEach(() => t.close());

  it("favorites: only is_favorite and visible, newest-first", async () => {
    expect((await filterPhotos(t.db, "favorites")).map((r) => r.id)).toEqual(["fav1", "fav2"]);
  });

  it("favorites: an undated favorite is listed after the dated ones", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "favNoDate", timestamp: null, rating: 5, isFavorite: true })]);
    expect((await filterPhotos(t.db, "favorites")).map((r) => r.id)).toEqual(["fav1", "fav2", "favNoDate"]);
  });

  it("hidden: only hidden rows", async () => {
    expect((await filterPhotos(t.db, "hidden")).map((r) => r.id)).toEqual(["hid"]);
  });

  it("deleted: only in_trashcan rows", async () => {
    expect((await filterPhotos(t.db, "deleted")).map((r) => r.id)).toEqual(["trash"]);
  });

  it("videos: only video type, visible", async () => {
    expect((await filterPhotos(t.db, "videos")).map((r) => r.id)).toEqual(["vid"]);
  });

  it("notimestamp: only null-timestamp visible rows", async () => {
    expect((await filterPhotos(t.db, "notimestamp")).map((r) => r.id)).toEqual(["nots"]);
  });

  it("recent: visible rows ordered by added_on desc", async () => {
    const ids = (await filterPhotos(t.db, "recent", { limit: 3 })).map((r) => r.id);
    expect(ids[0]).toBe("recent"); // most-recently added despite old timestamp
  });
});

describe("nolocation and noalbum views", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "here", latitude: 52.5, longitude: 13.4, addedOn: D(2024, 1, 1) }),
      remotePhoto({ id: "nowhere", addedOn: D(2024, 1, 3) }),
      remotePhoto({ id: "halfway", latitude: 52.5, addedOn: D(2024, 1, 2) }),
      remotePhoto({ id: "nowhereHidden", hidden: true }),
      remotePhoto({ id: "nowhereTrashed", inTrashcan: true }),
      remotePhoto({ id: "theirs", ownerId: 2 }),
    ]);
    await upsertUserAlbums(t.db, [
      {
        id: 1,
        title: "Mine",
        ownerId: 1,
        shared: false,
        favorited: false,
        coverHash: null,
        photoCount: 1,
        createdOn: null,
        lastModified: null,
        photoIds: ["here"],
      },
      {
        id: 2,
        title: "Shared with me",
        ownerId: 2,
        shared: true,
        favorited: false,
        coverHash: null,
        photoCount: 1,
        createdOn: null,
        lastModified: null,
        photoIds: ["nowhere"],
      },
    ]);
  });
  afterEach(() => t.close());

  it("nolocation: own visible photos missing a coordinate, oldest added first as on the server", async () => {
    expect((await filterPhotos(t.db, "nolocation", { ownerId: 1 })).map((r) => r.id)).toEqual(["halfway", "nowhere"]);
  });

  it("noalbum: own visible photos in none of the owner's albums; a shared album does not count", async () => {
    expect((await filterPhotos(t.db, "noalbum", { ownerId: 1 })).map((r) => r.id).sort()).toEqual(["halfway", "nowhere"]);
  });

  it("lists nothing for either view before the signed-in user is known", async () => {
    expect(await filterPhotos(t.db, "nolocation")).toEqual([]);
    expect(await filterPhotos(t.db, "noalbum", { ownerId: null })).toEqual([]);
  });

  it("counts both views for the owner", async () => {
    const counts = await filterCounts(t.db, ["nolocation", "noalbum", "favorites"], { ownerId: 1 });
    expect(counts).toEqual(expect.objectContaining({ nolocation: 2, noalbum: 2, favorites: 0, notimestamp: 0 }));
  });
});

describe("album + people queries", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "p1", timestamp: D(2024, 1, 2) }),
      remotePhoto({ id: "p2", timestamp: D(2024, 1, 1) }),
    ]);
  });
  afterEach(() => t.close());

  it("returns user albums with membership joined to remote_photo", async () => {
    await upsertUserAlbums(t.db, [
      {
        id: 1,
        title: "Trip",
        ownerId: 1,
        shared: false,
        favorited: true,
        coverHash: "hash-p1",
        photoCount: 2,
        createdOn: D(2024, 1, 1),
        lastModified: D(2024, 1, 1),
        photoIds: ["p1", "p2"],
      },
    ]);
    expect((await userAlbums(t.db)).map((a) => a.title)).toEqual(["Trip"]);
    expect((await userAlbumPhotos(t.db, 1)).map((p) => p.id)).toEqual(["p1", "p2"]);
  });

  it("returns auto albums newest-first", async () => {
    await upsertAutoAlbums(t.db, [
      { id: 1, title: "Old", timestamp: D(2020, 1, 1), favorited: false, photoCount: 1, coverHash: null, lastModified: 0 },
      { id: 2, title: "New", timestamp: D(2024, 1, 1), favorited: false, photoCount: 1, coverHash: null, lastModified: 0 },
    ]);
    expect((await autoAlbums(t.db)).map((a) => a.title)).toEqual(["New", "Old"]);
  });

  it("lists people with faces, most-photographed first", async () => {
    await upsertPersons(t.db, [
      { id: 1, name: "Ann", kind: "USER", faceCount: 3, coverPhotoHash: "h1", lastModified: 0 },
      { id: 2, name: "Bob", kind: "USER", faceCount: 10, coverPhotoHash: "h2", lastModified: 0 },
      { id: 3, name: "NoFaces", kind: "USER", faceCount: 0, coverPhotoHash: null, lastModified: 0 },
    ]);
    expect((await people(t.db)).map((p) => p.name)).toEqual(["Bob", "Ann"]);
  });
});
