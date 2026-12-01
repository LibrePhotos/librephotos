import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "../testing";
import { clearThumbRows, setThumbPath, thumbPathRows, THUMB_TOUCH_INTERVAL_MS, touchThumbs } from "../queries/thumb-cache";

async function add(t: TestDb, id: string, lastUsed: number): Promise<void> {
  await t.db.run(
    sql`INSERT INTO thumb_cache (photo_id, file_path, size_bytes, last_used) VALUES (${id}, ${`/t/${id}.jpg`}, 1, ${lastUsed})`
  );
}

describe("thumb cache queries", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("clears every row in one statement and returns the paths it removed", async () => {
    await add(t, "a", 1);
    await add(t, "b", 1);
    expect((await clearThumbRows(t.db)).sort()).toEqual(["/t/a.jpg", "/t/b.jpg"]);
    expect(await thumbPathRows(t.db)).toEqual([]);
  });

  it("repoints a row and touches only rows older than the interval", async () => {
    const now = 3 * THUMB_TOUCH_INTERVAL_MS;
    await add(t, "a", 1);
    await add(t, "b", now - 10);
    await setThumbPath(t.db, "a", "/new/a.jpg");
    await touchThumbs(t.db, ["a", "b"], now);
    const rows = await t.db.all<{ photo_id: string; file_path: string; last_used: number }>(
      sql`SELECT photo_id, file_path, last_used FROM thumb_cache ORDER BY photo_id`
    );
    expect(rows).toEqual([
      { photo_id: "a", file_path: "/new/a.jpg", last_used: now },
      { photo_id: "b", file_path: "/t/b.jpg", last_used: now - 10 },
    ]);
  });
});
