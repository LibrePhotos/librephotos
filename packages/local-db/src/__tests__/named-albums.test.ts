import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "../testing";
import {
  autoAlbumById,
  autoAlbums,
  firstCoverHash,
  placeAlbumsList,
  tagAlbumsList,
  thingAlbumsList,
} from "../queries/albums";
import { albumsContainingPhoto } from "../queries/detail";
import { remotePhoto, seedRemotePhotos } from "../fixtures";
import { defined } from "./defined";

describe("named album (thing/place/tag) list mirrors", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("firstCoverHash parses the first hash of a JSON array", async () => {
    expect(firstCoverHash(JSON.stringify(["h1", "h2"]))).toBe("h1");
    expect(firstCoverHash(JSON.stringify([]))).toBeNull();
    expect(firstCoverHash(null)).toBeNull();
    expect(firstCoverHash("not json")).toBeNull();
  });

  it("lists thing albums ordered by photo_count desc", async () => {
    await t.db.run(
      sql`INSERT INTO thing_album (id, title, photo_count, cover_hashes, last_modified) VALUES
          (1, 'Dog', 5, ${JSON.stringify(["dog-cover"])}, 100),
          (2, 'Cat', 20, ${JSON.stringify(["cat-cover"])}, 100)`
    );
    const rows = await thingAlbumsList(t.db);
    expect(rows.map((r) => r.title)).toEqual(["Cat", "Dog"]);
    expect(firstCoverHash(defined(rows[0]).cover_hashes)).toBe("cat-cover");
  });

  it("lists place albums", async () => {
    await t.db.run(
      sql`INSERT INTO place_album (id, title, photo_count, cover_hashes, geolocation_level, last_modified)
          VALUES (3, 'Berlin', 8, ${JSON.stringify(["b"])}, 1, 100)`
    );
    const rows = await placeAlbumsList(t.db);
    expect(rows).toHaveLength(1);
    expect(defined(rows[0]).title).toBe("Berlin");
  });

  it("lists tag albums", async () => {
    await t.db.run(
      sql`INSERT INTO tag_album (id, title, photo_count, cover_hashes, last_modified)
          VALUES (7, 'sunset', 3, ${JSON.stringify(["s"])}, 100)`
    );
    const rows = await tagAlbumsList(t.db);
    expect(rows).toHaveLength(1);
    expect(defined(rows[0]).title).toBe("sunset");
  });

  it("sorts thing and tag lists by name, and places by level", async () => {
    await t.db.run(
      sql`INSERT INTO thing_album (id, title, photo_count, cover_hashes, last_modified) VALUES
          (1, 'dog', 5, NULL, 100), (2, 'Cat', 20, NULL, 100), (3, 'bird', 9, NULL, 100)`
    );
    await t.db.run(
      sql`INSERT INTO place_album (id, title, photo_count, cover_hashes, geolocation_level, last_modified) VALUES
          (4, 'Mitte', 50, NULL, 3, 100), (5, 'Germany', 10, NULL, 1, 100), (6, 'Berlin', 30, NULL, 2, 100)`
    );
    await t.db.run(
      sql`INSERT INTO tag_album (id, title, photo_count, cover_hashes, last_modified) VALUES
          (7, 'sunset', 3, NULL, 100), (8, 'Beach', 1, NULL, 100)`
    );
    expect((await thingAlbumsList(t.db, "name")).map((r) => r.title)).toEqual(["bird", "Cat", "dog"]);
    expect((await thingAlbumsList(t.db, "level")).map((r) => r.title)).toEqual(["Cat", "bird", "dog"]);
    expect((await placeAlbumsList(t.db, "level")).map((r) => r.title)).toEqual(["Germany", "Berlin", "Mitte"]);
    expect((await placeAlbumsList(t.db)).map((r) => r.title)).toEqual(["Mitte", "Berlin", "Germany"]);
    expect((await tagAlbumsList(t.db, "name")).map((r) => r.title)).toEqual(["Beach", "sunset"]);
  });
});

describe("event (auto album) list", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await t.db.run(
      sql`INSERT INTO auto_album (id, title, timestamp, photo_count, cover_hash) VALUES
          (1, 'Zoo day', 200, 4, 'z'), (2, 'alps trip', 100, 9, 'a'), (3, 'Undated', NULL, 1, NULL)`
    );
  });
  afterEach(() => t.close());

  it("sorts newest first by default, undated last, and by name, age or size on request", async () => {
    const titles = async (sort?: Parameters<typeof autoAlbums>[1]) => (await autoAlbums(t.db, sort)).map((r) => r.id);
    expect(await titles()).toEqual([1, 2, 3]);
    expect(await titles("date_asc")).toEqual([2, 1, 3]);
    expect(await titles("name")).toEqual([2, 3, 1]);
    expect(await titles("count_desc")).toEqual([2, 1, 3]);
  });

  it("reads one event's row, or null for an unknown id", async () => {
    expect(await autoAlbumById(t.db, 1)).toMatchObject({ id: 1, title: "Zoo day", timestamp: 200, cover_hash: "z" });
    expect(await autoAlbumById(t.db, 99)).toBeNull();
  });
});

describe("albumsContainingPhoto", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("carries each user album's owner, and none for an event", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "h1" })]);
    await t.db.run(
      sql`INSERT INTO user_album (id, title, owner_id, photo_count) VALUES (1, 'Mine', 1, 1), (2, 'Theirs', 2, 1)`
    );
    await t.db.run(sql`INSERT INTO user_album_photo (album_id, photo_id) VALUES (1, 'p1'), (2, 'p1')`);
    await t.db.run(sql`INSERT INTO auto_album (id, title, photo_count) VALUES (3, 'Event', 1)`);
    await t.db.run(sql`INSERT INTO auto_album_photo (album_id, photo_id) VALUES (3, 'p1')`);
    const rows = await albumsContainingPhoto(t.db, "p1");
    expect(rows.map((r) => [r.kind, r.title, r.owner_id])).toEqual([
      ["auto", "Event", null],
      ["user", "Mine", 1],
      ["user", "Theirs", 2],
    ]);
  });
});
