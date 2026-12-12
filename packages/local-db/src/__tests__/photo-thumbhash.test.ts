import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { createBetterSqliteExecutor } from "../better-sqlite3";
import { createDatabase } from "../database";
import { MIGRATIONS, runMigrations } from "../migrate";
import { autoAlbumPhotos, userAlbumPhotos } from "../queries/albums";
import { filterPhotos } from "../queries/filters";
import { onThisDay } from "../queries/memories";
import { offlineSearch } from "../queries/search";
import { getSyncState } from "../queries/sync-state";
import { mergedTimelinePage, remoteTimelinePage, undatedTimelineRows } from "../queries/timeline";
import { recordSeenSql, sweepUnseen } from "../reset";
import { runBatch } from "../batch";
import { createTestDb, insertLocalAlbum, insertLocalAsset, remotePhoto, type TestDb } from "../testing";
import { upsertRemotePhotos } from "../writers";

const SKY = "4QYKhJqGh4eAh4iHiHeAdQj4iA==";

describe("a photo's ThumbHash", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("follows the server's: a new one, another after a turn, none when it was cleared", async () => {
    const stored = () => t.db.get(sql`SELECT thumbhash FROM remote_photo WHERE id = 'p1'`);
    for (const thumbhash of [null, SKY, "turned", null]) {
      await upsertRemotePhotos(t.db, [remotePhoto({ id: "p1", thumbhash })]);
      expect(await stored()).toEqual({ thumbhash });
    }
  });

  it("comes with the photo in every list the grids read", async () => {
    const taken = Date.UTC(2020, 5, 15, 12);
    await upsertRemotePhotos(t.db, [
      remotePhoto({ id: "dated", thumbhash: SKY, timestamp: taken, isFavorite: true, searchLocation: "Lisbon" }),
      remotePhoto({ id: "undated", thumbhash: "undated", timestamp: null }),
    ]);
    await t.db.run(sql`INSERT INTO user_album_photo (album_id, photo_id, ordering) VALUES (1, 'dated', 0)`);
    await t.db.run(sql`INSERT INTO auto_album_photo (album_id, photo_id, ordering) VALUES (1, 'dated', 0)`);

    const dated = [
      (await remoteTimelinePage(t.db, { limit: 5 })).rows,
      (await mergedTimelinePage(t.db, { limit: 5 })).rows,
      await filterPhotos(t.db, "favorites"),
      await userAlbumPhotos(t.db, 1),
      await autoAlbumPhotos(t.db, 1),
      await onThisDay(t.db, { today: new Date(2024, 5, 15) }),
      (await offlineSearch(t.db, "Lisbon")).photos,
    ];
    for (const rows of dated) expect(rows.map((row) => row.thumbhash)).toEqual([SKY]);
    expect((await undatedTimelineRows(t.db, { limit: 5 })).map((row) => row.thumbhash)).toEqual(["undated"]);
  });

  it("is missing for a photo that is only on this phone", async () => {
    await insertLocalAsset(t.db, { id: "l1", hash: "only-here" });
    await insertLocalAlbum(t.db, { id: "camera", backupSelection: 1, assetIds: ["l1"] });
    expect((await mergedTimelinePage(t.db, { limit: 5 })).rows.map((row) => row.thumbhash)).toEqual([null]);
  });
});

describe("photos synced before the phone kept ThumbHashes", () => {
  it("stay on screen and are read again, without the ones the server dropped", async () => {
    const before = MIGRATIONS.findIndex((m) => m.tag === "0012_photo_thumbhash");
    const sqlite = new Database(":memory:");
    const executor = createBetterSqliteExecutor(sqlite);
    const db = createDatabase(executor);
    const photos = () => db.all(sql`SELECT id, thumbhash FROM remote_photo ORDER BY id`);
    try {
      await runMigrations(executor, { migrations: MIGRATIONS.slice(0, before) });
      sqlite.exec(`INSERT INTO remote_photo (id, image_hash, owner_id, added_on, last_modified, type, bucket_day, bucket_month)
                   VALUES ('gone', 'h0', 1, 1, 1, 'image', '2024-01-01', '2024-01'), ('p1', 'h1', 1, 1, 1, 'image', '2024-01-01', '2024-01');
                   INSERT INTO sync_state (entity, cursor_id, cursor_modified, status) VALUES ('photo', 'c9', 9, 'done'), ('person', 'c5', 5, 'done');
                   INSERT INTO sync_seen (entity, id) VALUES ('photo', 'gone')`);

      expect((await runMigrations(executor)).wiped).toBe(false);

      expect(await photos()).toEqual([
        { id: "gone", thumbhash: null },
        { id: "p1", thumbhash: null },
      ]);
      expect(await getSyncState(db, "photo")).toMatchObject({ cursor_id: null, cursor_modified: null, status: "idle" });
      expect(await getSyncState(db, "person")).toMatchObject({ cursor_id: "c5", cursor_modified: 5, status: "done" });

      await upsertRemotePhotos(db, [remotePhoto({ id: "p1", imageHash: "h1", thumbhash: SKY })]);
      await runBatch(db, recordSeenSql("photo", ["p1"]));
      await sweepUnseen(db, "photo");
      expect(await photos()).toEqual([{ id: "p1", thumbhash: SKY }]);
    } finally {
      sqlite.close();
    }
  });
});
