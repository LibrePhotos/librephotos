import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import {
  clearThumbs,
  evictForCap,
  lruCandidates,
  recordThumb,
  sweepThumbFiles,
  THUMB_TOUCH_INTERVAL_MS,
  touchThumbs,
  type ThumbFiles,
} from "../thumbs";

class Disk implements ThumbFiles {
  files = new Set<string>();
  failOn: string | null = null;
  async list() {
    return [...this.files];
  }
  async remove(path: string) {
    if (path === this.failOn) throw new Error("killed");
    this.files.delete(path);
  }
}

async function rows(t: TestDb): Promise<string[]> {
  return (await t.db.all<{ photo_id: string }>(sql`SELECT photo_id FROM thumb_cache ORDER BY photo_id`)).map(
    (r) => r.photo_id
  );
}

async function cached(t: TestDb, disk: Disk, id: string, now: number): Promise<void> {
  disk.files.add(`/thumbs/${id}.jpg`);
  await recordThumb(t.db, { photoId: id, filePath: `/thumbs/${id}.jpg`, sizeBytes: 100, now });
}

describe("thumb cache files", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  it("removes the row before the file, so a kill during eviction leaves no row without a file", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    await cached(t, disk, "b", 2);
    disk.failOn = "/thumbs/a.jpg";

    await expect(evictForCap(t.db, disk, 100, 200, "c")).rejects.toThrow("killed");

    expect(await rows(t)).toEqual(["b"]);
    expect(disk.files.has("/thumbs/a.jpg")).toBe(true);
  });

  it("deletes the files when the cache is cleared", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    await cached(t, disk, "b", 2);

    await clearThumbs(t.db, disk);

    expect(await rows(t)).toEqual([]);
    expect(disk.files.size).toBe(0);
  });

  it("sweeps files without a row and rows without a file", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    await cached(t, disk, "b", 2);
    disk.files.add("/thumbs/orphan.jpg");
    disk.files.delete("/thumbs/b.jpg");

    expect(await sweepThumbFiles(t.db, disk)).toEqual({ files: 1, rows: 1 });

    expect(await rows(t)).toEqual(["a"]);
    expect([...disk.files]).toEqual(["/thumbs/a.jpg"]);
  });

  it("evicts the thumbnail shown longest ago, not the one downloaded first", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    await cached(t, disk, "b", 2);
    const now = 2 * THUMB_TOUCH_INTERVAL_MS;

    await touchThumbs(t.db, ["a"], now);
    await evictForCap(t.db, disk, 100, 200, "c");

    expect(await rows(t)).toEqual(["a"]);
    expect(disk.files.has("/thumbs/b.jpg")).toBe(false);
  });

  it("writes a touch at most once per interval, so showing a tile does not re-run the queries that read it", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    const now = 2 * THUMB_TOUCH_INTERVAL_MS;

    await touchThumbs(t.db, ["a"], now);
    await touchThumbs(t.db, ["a"], now + 1_000);

    expect((await lruCandidates(t.db)).map((r) => r.last_used)).toEqual([now]);
  });
});
