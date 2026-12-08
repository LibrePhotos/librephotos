import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "../testing";
import { seedRemotePhotos, remotePhoto } from "../fixtures";
import {
  clearRecentSearches,
  datePrefixFor,
  getRecentSearches,
  offlineSearch,
  pushRecentSearch,
} from "../queries/search";
import { defined } from "./defined";

describe("offline search", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("datePrefixFor understands year / month / day terms", async () => {
    expect(datePrefixFor("2024")).toBe("2024-%");
    expect(datePrefixFor("2024-6")).toBe("2024-06-%");
    expect(datePrefixFor("2024-06-5")).toBe("2024-06-05");
    expect(datePrefixFor("beach")).toBeNull();
  });

  it("matches photos by search_location", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "p1", imageHash: "h1", searchLocation: "Berlin, Germany" }),
      remotePhoto({ id: "p2", imageHash: "h2", searchLocation: "Paris, France" }),
    ]);
    const res = await offlineSearch(t.db, "berlin");
    expect(res.photos.map((p) => p.image_hash)).toEqual(["h1"]);
  });

  it("matches photos by date term via bucket_day", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "p1", imageHash: "h1", timestamp: Date.UTC(2022, 5, 1) }),
      remotePhoto({ id: "p2", imageHash: "h2", timestamp: Date.UTC(2024, 5, 1) }),
    ]);
    const res = await offlineSearch(t.db, "2024");
    expect(res.photos).toHaveLength(1);
    expect(defined(res.photos[0]).image_hash).toBe("h2");
  });

  it("filters by type and date span and orders before the limit", async () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      remotePhoto({ id: `n${i}`, imageHash: `new${i}`, timestamp: Date.UTC(2024, 5, i + 1), searchLocation: "Oslo" })
    );
    await seedRemotePhotos(t.db, [
      ...rows,
      remotePhoto({ id: "o1", imageHash: "old", timestamp: Date.UTC(2019, 0, 1), searchLocation: "Oslo" }),
      remotePhoto({ id: "v1", imageHash: "vid", type: "video", timestamp: Date.UTC(2019, 6, 1), searchLocation: "Oslo" }),
      remotePhoto({ id: "u1", imageHash: "undated", timestamp: null, searchLocation: "Oslo" }),
    ]);

    const oldest = await offlineSearch(t.db, "oslo", { limit: 2, order: "oldest", takenBefore: "2024-12-31" });
    expect(oldest.photos.map((p) => p.image_hash)).toEqual(["old", "vid"]);

    const span = await offlineSearch(t.db, "oslo", { limit: 2, takenAfter: "2019-01-01", takenBefore: "2019-12-31" });
    expect(span.photos.map((p) => p.image_hash)).toEqual(["vid", "old"]);

    const videos = await offlineSearch(t.db, "oslo", { limit: 2, media: "video" });
    expect(videos.photos.map((p) => p.image_hash)).toEqual(["vid"]);

    const images = await offlineSearch(t.db, "oslo", { media: "image" });
    expect(images.photos.map((p) => p.image_hash)).not.toContain("vid");
    expect(images.photos).toHaveLength(7);
  });

  it("matches people and albums by name/title", async () => {
    await t.db.run(sql`INSERT INTO person (id, name, face_count) VALUES (1, 'Alice Smith', 10), (2, 'Bob', 2)`);
    await t.db.run(
      sql`INSERT INTO user_album (id, title, shared, favorited, photo_count) VALUES (5, 'Alice Birthday', 0, 0, 3)`
    );
    await t.db.run(sql`INSERT INTO thing_album (id, title, photo_count) VALUES (9, 'alice art', 1)`);
    const res = await offlineSearch(t.db, "alice");
    expect(res.people.map((p) => p.name)).toEqual(["Alice Smith"]);
    expect(res.albums.map((a) => a.kind).sort()).toEqual(["thing", "user"]);
  });

  it("excludes hidden/trashed photos", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "p1", imageHash: "h1", searchLocation: "Rome", hidden: true }),
      remotePhoto({ id: "p2", imageHash: "h2", searchLocation: "Rome", inTrashcan: true }),
      remotePhoto({ id: "p3", imageHash: "h3", searchLocation: "Rome" }),
    ]);
    const res = await offlineSearch(t.db, "rome");
    expect(res.photos.map((p) => p.image_hash)).toEqual(["h3"]);
  });

  it("returns empty for a blank query", async () => {
    const res = await offlineSearch(t.db, "   ");
    expect(res).toEqual({ photos: [], people: [], albums: [] });
  });
});

describe("recent searches", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("pushes MRU-first, dedups case-insensitively, and caps at 8", async () => {
    await pushRecentSearch(t.db, "beach", 1);
    await pushRecentSearch(t.db, "sunset", 2);
    await pushRecentSearch(t.db, "Beach", 3);
    expect(await getRecentSearches(t.db)).toEqual(["Beach", "sunset"]);

    for (let i = 0; i < 10; i++) (await pushRecentSearch(t.db, `term${i}`, 10 + i));
    expect(await getRecentSearches(t.db)).toHaveLength(8);
    expect((await getRecentSearches(t.db))[0]).toBe("term9");
  });

  it("clears recent searches", async () => {
    await pushRecentSearch(t.db, "x", 1);
    await clearRecentSearches(t.db);
    expect(await getRecentSearches(t.db)).toEqual([]);
  });
});
