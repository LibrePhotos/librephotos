import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { THUMB_TOUCH_INTERVAL_MS, touchThumbs } from "@librephotos/local-db";
import {
  clearThumbs,
  createThumbLock,
  evictForCap,
  lruCandidates,
  recordThumb,
  sweepThumbFiles,
  type ThumbFiles,
} from "../thumbs";

const DIR = "file:///cache/thumbs/";

class Disk implements ThumbFiles {
  dir = DIR;
  names = new Set<string>();
  failOn: string | null = null;
  async list() {
    return [...this.names];
  }
  async remove(path: string) {
    if (path === this.failOn) throw new Error("killed");
    this.names.delete(path.slice(DIR.length));
  }
}

async function rows(t: TestDb): Promise<{ photo_id: string; file_path: string }[]> {
  return await t.db.all<{ photo_id: string; file_path: string }>(
    sql`SELECT photo_id, file_path FROM thumb_cache ORDER BY photo_id`
  );
}

async function ids(t: TestDb): Promise<string[]> {
  return (await rows(t)).map((r) => r.photo_id);
}

async function cached(t: TestDb, disk: Disk, id: string, now: number, dir = DIR): Promise<void> {
  disk.names.add(`${id}.jpg`);
  await recordThumb(t.db, { photoId: id, filePath: `${dir}${id}.jpg`, sizeBytes: 100, now });
}

describe("thumb cache files", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  it("removes the row before the file, so a kill during eviction leaves no row without a file", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    await cached(t, disk, "b", 2);
    disk.failOn = `${DIR}a.jpg`;

    await expect(evictForCap(t.db, disk, 100, 200, "c")).rejects.toThrow("killed");

    expect(await ids(t)).toEqual(["b"]);
    expect(disk.names.has("a.jpg")).toBe(true);
  });

  it("deletes the files when the cache is cleared", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    await cached(t, disk, "b", 2);

    await clearThumbs(t.db, disk);

    expect(await ids(t)).toEqual([]);
    expect(disk.names.size).toBe(0);
  });

  it("keeps rows and files in step when Clear cache is tapped during a prefetch", async () => {
    const disk = new Disk();
    const lock = createThumbLock();
    await cached(t, disk, "a", 1);
    let finishDownload = (): void => undefined;
    const downloading = new Promise<void>((resolve) => {
      finishDownload = resolve;
    });

    const prefetch = lock(async () => {
      disk.names.add("a.jpg");
      await downloading;
      await recordThumb(t.db, { photoId: "a", filePath: `${DIR}a.jpg`, sizeBytes: 100, now: 2 });
    });
    const clear = lock(() => clearThumbs(t.db, disk));
    finishDownload();
    await Promise.all([prefetch, clear]);

    expect(await ids(t)).toEqual([]);
    expect(disk.names.size).toBe(0);
  });

  it("sweeps files without a row and rows without a file", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    await cached(t, disk, "b", 2);
    disk.names.add("orphan.jpg");
    disk.names.delete("b.jpg");

    expect(await sweepThumbFiles(t.db, disk)).toEqual({ files: 1, rows: 1, moved: 0 });

    expect(await ids(t)).toEqual(["a"]);
    expect([...disk.names]).toEqual(["a.jpg"]);
  });

  it("keeps the cache when an update moves the app's folder, and points the rows at the new one", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1, "file:///old-container/cache/thumbs/");

    expect(await sweepThumbFiles(t.db, disk)).toEqual({ files: 0, rows: 0, moved: 1 });

    expect(await rows(t)).toEqual([{ photo_id: "a", file_path: `${DIR}a.jpg` }]);
    expect([...disk.names]).toEqual(["a.jpg"]);
  });

  it("evicts the thumbnail shown longest ago, not the one downloaded first", async () => {
    const disk = new Disk();
    await cached(t, disk, "a", 1);
    await cached(t, disk, "b", 2);
    const now = 2 * THUMB_TOUCH_INTERVAL_MS;

    await touchThumbs(t.db, ["a"], now);
    await evictForCap(t.db, disk, 100, 200, "c");

    expect(await ids(t)).toEqual(["a"]);
    expect(disk.names.has("b.jpg")).toBe(false);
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
