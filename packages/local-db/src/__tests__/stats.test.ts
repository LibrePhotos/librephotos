import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "../testing";
import { seedRemotePhotos, remotePhoto } from "../fixtures";
import { libraryStats } from "../queries/counts";

describe("libraryStats", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("counts the timeline's items like the web, videos among them, and albums/people", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "p1", imageHash: "h1" }),
      remotePhoto({ id: "p2", imageHash: "h2", isFavorite: true }),
      remotePhoto({ id: "v1", imageHash: "h3", type: "video" }),
      remotePhoto({ id: "t1", imageHash: "h4", inTrashcan: true }),
      remotePhoto({ id: "x1", imageHash: "h5", hidden: true }),
      remotePhoto({ id: "a1", imageHash: "h6", archived: true }),
    ]);
    await t.db.run(sql`INSERT INTO person (id, name, face_count) VALUES (1, 'A', 5), (2, 'B', 0)`);
    await t.db.run(
      sql`INSERT INTO user_album (id, title, owner_id, shared, favorited, photo_count) VALUES (1, 'Al', 7, 0, 0, 2), (2, 'Theirs', 8, 1, 0, 4)`,
    );
    await t.db.run(sql`INSERT INTO place_album (id, title, photo_count) VALUES (1, 'Rome', 3)`);
    await t.db.run(sql`INSERT INTO thing_album (id, title, photo_count) VALUES (1, 'Dog', 1)`);

    const stats = await libraryStats(t.db, 7);
    expect(stats.photos).toBe(3);
    expect(stats.videos).toBe(1);
    expect(stats.favorites).toBe(1);
    expect(stats.people).toBe(1); // only face_count > 0
    expect(stats.albums).toBe(1);
    expect(stats.places).toBe(1);
    expect(stats.things).toBe(1);
  });

  it("counts only the user's own albums, not ones shared with them", async () => {
    await t.db.run(
      sql`INSERT INTO user_album (id, title, owner_id, shared, favorited, photo_count) VALUES (1, 'Mine', 7, 0, 0, 1), (2, 'Theirs', 8, 1, 0, 1), (3, 'Local', NULL, 0, 0, 0)`,
    );
    expect((await libraryStats(t.db, 7)).albums).toBe(2);
    expect((await libraryStats(t.db, null)).albums).toBe(1);
  });
});
