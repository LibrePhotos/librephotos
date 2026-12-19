/**
 * @jest-environment node
 */
import { createTestDb, type TestDb } from "../testing";
import {
  timelineBuckets,
  timelineCursorFor,
  timelinePage,
  undatedTimelineCount,
  undatedTimelineRows,
} from "../queries/timeline";
import { insertLocalAlbum, insertLocalAsset, remotePhoto, seedRemotePhotos } from "../fixtures";

const D = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

describe("merged timeline", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("returns only visible, timestamped remote photos newest-first", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "a", timestamp: D(2024, 1, 3) }),
      remotePhoto({ id: "b", timestamp: D(2024, 1, 1) }),
      remotePhoto({ id: "c", timestamp: D(2024, 1, 2) }),
      remotePhoto({ id: "hid", timestamp: D(2024, 1, 5), hidden: true }),
      remotePhoto({ id: "trash", timestamp: D(2024, 1, 6), inTrashcan: true }),
      remotePhoto({ id: "rm", timestamp: D(2024, 1, 7), removed: true }),
      remotePhoto({ id: "nots", timestamp: null }),
    ]);
    const { rows } = await timelinePage(t.db, { limit: 100 });
    expect(rows.map((r) => r.remote_id)).toEqual(["a", "c", "b"]);
    expect(rows.every((r) => r.local_id === null)).toBe(true);
  });

  it("keyset-paginates without gaps or duplicates", async () => {
    const rows = Array.from({ length: 25 }, (_, i) =>
      remotePhoto({ id: `p${String(i).padStart(2, "0")}`, timestamp: D(2024, 1, 1) + i * 86400000 })
    );
    await seedRemotePhotos(t.db, rows);

    const seen: (string | null)[] = [];
    let cursor = null as null | { timestamp: number; sortId: string };
    for (let guard = 0; guard < 10; guard++) {
      const page = await timelinePage(t.db, { limit: 10, cursor });
      seen.push(...page.rows.map((r) => r.remote_id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen).toHaveLength(25);
    expect(new Set(seen).size).toBe(25);
    // Descending by timestamp.
    expect(seen[0]).toBe("p24");
    expect(seen[24]).toBe("p00");
  });

  it("groups buckets by day with correct counts", async () => {
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "a", timestamp: D(2024, 1, 3), bucketDay: "2024-01-03" }),
      remotePhoto({ id: "b", timestamp: D(2024, 1, 3), bucketDay: "2024-01-03" }),
      remotePhoto({ id: "c", timestamp: D(2024, 1, 2), bucketDay: "2024-01-02" }),
    ]);
    const buckets = await timelineBuckets(t.db);
    expect(buckets).toEqual([
      { bucket_day: "2024-01-03", count: 2 },
      { bucket_day: "2024-01-02", count: 1 },
    ]);
  });

  describe("local-only arm (union shape, Phase 3 preview)", () => {
    it("includes a backup-selected local asset with no remote counterpart", async () => {
      await insertLocalAsset(t.db, { id: "L1", hash: "onlylocal", createdAt: D(2024, 2, 1) });
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L1"] });

      const { rows } = await timelinePage(t.db, { limit: 100 });
      expect(rows).toHaveLength(1);
      expect(rows[0].local_id).toBe("L1");
      expect(rows[0].remote_id).toBeNull();
      expect(rows[0].image_hash).toBe("onlylocal");
    });

    it("absorbs a local asset whose hash matches a remote photo (join, no dup)", async () => {
      await seedRemotePhotos(t.db, [remotePhoto({ id: "r1", imageHash: "shared", timestamp: D(2024, 2, 2) })]);
      await insertLocalAsset(t.db, { id: "L2", hash: "shared", createdAt: D(2024, 2, 2) });
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L2"] });

      const { rows } = await timelinePage(t.db, { limit: 100 });
      expect(rows).toHaveLength(1);
      expect(rows[0].remote_id).toBe("r1");
      expect(rows[0].local_id).toBe("L2"); // "also on this device"
      expect(rows[0].local_uri).toBe("ph://L2");
    });

    it("excludes assets not in a backup-selected album, or in an excluded album", async () => {
      await insertLocalAsset(t.db, { id: "L3", hash: "h3", createdAt: D(2024, 2, 3) });
      await insertLocalAsset(t.db, { id: "L4", hash: "h4", createdAt: D(2024, 2, 4) });
      await insertLocalAlbum(t.db, { id: "excluded", backupSelection: 2, assetIds: ["L4"] });
      await insertLocalAsset(t.db, { id: "L5", hash: "h5", createdAt: D(2024, 2, 5) });
      await insertLocalAlbum(t.db, { id: "sel", backupSelection: 1, assetIds: ["L5"] });

      const { rows } = await timelinePage(t.db, { limit: 100 });
      expect(rows.map((r) => r.local_id)).toEqual(["L5"]);
    });

    /**
     * Device report: "backed up images disappear from the timeline."
     *
     * The two arms disagreed about what "already on the server" meant: the
     * local arm dropped an asset on the mere existence of a remote row, the
     * remote arm only showed rows that were *visible*. Anything in between —
     * most importantly a freshly uploaded photo the server has not dated yet —
     * fell through both arms and vanished from the app while sitting on the
     * phone. Each of these must appear exactly once, from the camera roll.
     */
    describe.each([
      ["the server has not dated it yet (fresh upload, no EXIF)", { timestamp: null }],
      ["it was hidden on the server", { hidden: true }],
      ["it was moved to the server trash", { inTrashcan: true }],
      ["it was deleted on the server", { removed: true }],
      ["all of the above at once", { timestamp: null, hidden: true, removed: true }],
    ])("a backed-up photo still on the device stays visible when %s", (_label, overrides) => {
      beforeEach(async () => {
        await seedRemotePhotos(t.db, [
          remotePhoto({ id: "r1", imageHash: "backed-up", timestamp: D(2024, 4, 1), ...overrides }),
        ]);
        await insertLocalAsset(t.db, { id: "L1", hash: "backed-up", createdAt: D(2024, 4, 1) });
        await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L1"] });
      });

      it("appears exactly once, as the camera-roll copy", async () => {
        const { rows } = await timelinePage(t.db, { limit: 100 });
        expect(rows).toHaveLength(1);
        expect(rows[0].local_id).toBe("L1");
        expect(rows[0].local_uri).toBe("ph://L1");
        expect(rows[0].image_hash).toBe("backed-up");
      });

      it("is counted once in the day buckets", async () => {
        expect((await timelineBuckets(t.db)).reduce((n, b) => n + b.count, 0)).toBe(1);
      });

      it("can still anchor the viewer's window", async () => {
        expect(await timelineCursorFor(t.db, "L1")).toEqual({ timestamp: D(2024, 4, 1), sortId: "L1" });
      });
    });

    it("does not double-count a photo whose remote row IS visible", async () => {
      await seedRemotePhotos(t.db, [
        remotePhoto({ id: "r1", imageHash: "shared", timestamp: D(2024, 4, 1) }),
      ]);
      await insertLocalAsset(t.db, { id: "L1", hash: "shared", createdAt: D(2024, 4, 1) });
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L1"] });

      const { rows } = await timelinePage(t.db, { limit: 100 });
      expect(rows).toHaveLength(1);
      expect(rows[0].remote_id).toBe("r1"); // the server row wins
      expect(rows[0].local_id).toBe("L1"); // "also on this device"
      expect((await timelineBuckets(t.db)).reduce((n, b) => n + b.count, 0)).toBe(1);
    });

    it("limits each arm without losing the merge order", async () => {
      // Ten remote and ten local rows interleaved in time. If either arm were
      // limited *before* the interleave was understood — or not limited at all —
      // this page would not alternate.
      await seedRemotePhotos(
        t.db,
        Array.from({ length: 10 }, (_, i) =>
          remotePhoto({ id: `r${i}`, imageHash: `rh${i}`, timestamp: D(2024, 1, 1) + i * 2 * 3600_000 })
        )
      );
      for (let i = 0; i < 10; i++) {
        await insertLocalAsset(t.db, {
          id: `L${i}`,
          hash: `lh${i}`,
          createdAt: D(2024, 1, 1) + (i * 2 + 1) * 3600_000,
        });
      }
      await insertLocalAlbum(t.db, {
        id: "cam",
        backupSelection: 1,
        assetIds: Array.from({ length: 10 }, (_, i) => `L${i}`),
      });

      const { rows } = await timelinePage(t.db, { limit: 6 });
      expect(rows.map((r) => r.remote_id ?? r.local_id)).toEqual([
        "L9",
        "r9",
        "L8",
        "r8",
        "L7",
        "r7",
      ]);
    });

    it("orders remote and local rows together by timestamp", async () => {
      await seedRemotePhotos(t.db, [
        remotePhoto({ id: "r-old", imageHash: "ro", timestamp: D(2024, 1, 1) }),
        remotePhoto({ id: "r-new", imageHash: "rn", timestamp: D(2024, 3, 1) }),
      ]);
      await insertLocalAsset(t.db, { id: "L-mid", hash: "lm", createdAt: D(2024, 2, 1) });
      await insertLocalAlbum(t.db, { id: "sel", backupSelection: 1, assetIds: ["L-mid"] });

      const { rows } = await timelinePage(t.db, { limit: 100 });
      expect(rows.map((r) => r.remote_id ?? r.local_id)).toEqual(["r-new", "L-mid", "r-old"]);
    });
  });

  /**
   * Paging *up* the timeline, which is what lets the viewer open a window around
   * a photo instead of loading everything above it. Both shapes of the query
   * (remote-only and merged) have to behave identically here — the viewer does
   * not know which one it will get.
   */
  describe.each([
    ["remote fast path", false],
    ["merged path", true],
  ])("windowing — %s", (_label, withLocal) => {
    const IDS = Array.from({ length: 9 }, (_, i) => `p${i}`);

    beforeEach(async () => {
      await seedRemotePhotos(
        t.db,
        IDS.map((id, i) => remotePhoto({ id, imageHash: `h-${id}`, timestamp: D(2024, 1, 1) + i * 86400000 }))
      );
      if (withLocal) {
        // Forces the union shape without adding a row to the page under test:
        // this asset is backup-selected (so the merged query is chosen) but its
        // hash is already on the server, so the local arm absorbs it.
        await insertLocalAsset(t.db, { id: "Lx", hash: "h-p0", createdAt: D(2024, 1, 1) });
        await insertLocalAlbum(t.db, { id: "sel", backupSelection: 1, assetIds: ["Lx"] });
      }
    });

    it("reads a window centred on a photo in the middle", async () => {
      const anchor = await timelineCursorFor(t.db, "p4");
      const older = await timelinePage(t.db, { limit: 3, cursor: anchor, direction: "older", inclusive: true });
      const newer = await timelinePage(t.db, { limit: 3, cursor: anchor, direction: "newer" });

      expect(older.rows.map((r) => r.remote_id)).toEqual(["p4", "p3", "p2"]);
      // Newest-first, and it stops immediately above the anchor.
      expect(newer.rows.map((r) => r.remote_id)).toEqual(["p7", "p6", "p5"]);
    });

    it("walks all the way to the newest photo and stops there", async () => {
      let cursor = await timelineCursorFor(t.db, "p0");
      const seen: (string | null)[] = [];
      for (let guard = 0; guard < 10; guard++) {
        const p = await timelinePage(t.db, { limit: 4, cursor, direction: "newer" });
        // Each page arrives newest-first and each page is newer than the last,
        // which is exactly how the viewer prepends them to its window.
        seen.unshift(...p.rows.map((r) => r.remote_id));
        if (!p.nextCursor) break;
        cursor = p.nextCursor;
      }
      expect(seen).toEqual(["p8", "p7", "p6", "p5", "p4", "p3", "p2", "p1"]);
      // Asking again from the top yields nothing — the end of the timeline.
      const top = await timelineCursorFor(t.db, "p8");
      expect((await timelinePage(t.db, { limit: 4, cursor: top, direction: "newer" })).rows).toHaveLength(0);
    });

    it("walks all the way to the oldest photo and stops there", async () => {
      let cursor = await timelineCursorFor(t.db, "p8");
      const seen: (string | null)[] = [];
      for (let guard = 0; guard < 10; guard++) {
        const p = await timelinePage(t.db, { limit: 4, cursor, direction: "older" });
        seen.push(...p.rows.map((r) => r.remote_id));
        if (!p.nextCursor) break;
        cursor = p.nextCursor;
      }
      expect(seen).toEqual(["p7", "p6", "p5", "p4", "p3", "p2", "p1", "p0"]);
      const bottom = await timelineCursorFor(t.db, "p0");
      expect((await timelinePage(t.db, { limit: 4, cursor: bottom, direction: "older" })).rows).toHaveLength(0);
    });

    it("an inclusive page starts at the cursor row itself", async () => {
      const anchor = await timelineCursorFor(t.db, "p4");
      expect(
        (await timelinePage(t.db, { limit: 2, cursor: anchor, direction: "older", inclusive: true })).rows[0]
          .remote_id
      ).toBe("p4");
      expect(
        (await timelinePage(t.db, { limit: 2, cursor: anchor, direction: "older" })).rows[0].remote_id
      ).toBe("p3");
    });
  });

  describe("timelineCursorFor", () => {
    it("prefers the remote row for a camera-roll asset already on the server", async () => {
      await seedRemotePhotos(t.db, [remotePhoto({ id: "r1", imageHash: "shared", timestamp: D(2024, 2, 2) })]);
      await insertLocalAsset(t.db, { id: "L2", hash: "shared", createdAt: D(2024, 2, 2) });
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L2"] });

      // The timeline row for this photo is the remote one (the local arm
      // excludes it), so the anchor has to be the remote key or the window
      // would be centred on a row that is not in it.
      expect(await timelineCursorFor(t.db, "L2")).toEqual({ timestamp: D(2024, 2, 2), sortId: "r1" });
      expect((await timelineCursorFor(t.db, "shared"))?.sortId).toBe("r1");
    });

    it("anchors an unhashed camera-roll asset on its own row", async () => {
      await insertLocalAsset(t.db, { id: "L9", hash: null, createdAt: D(2024, 5, 5) });
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L9"] });
      expect(await timelineCursorFor(t.db, "L9")).toEqual({ timestamp: D(2024, 5, 5), sortId: "L9" });
    });

    it("is null for a photo that is not in the visible timeline", async () => {
      await seedRemotePhotos(t.db, [remotePhoto({ id: "hid", imageHash: "hh", timestamp: D(2024, 1, 1), hidden: true })]);
      expect(await timelineCursorFor(t.db, "hid")).toBeNull();
      expect(await timelineCursorFor(t.db, "ghost")).toBeNull();
    });
  });
  describe("undated tail", () => {
    it("lists visible undated photos newest-added first and counts them", async () => {
      await seedRemotePhotos(t.db, [
        remotePhoto({ id: "dated", timestamp: D(2024, 1, 1) }),
        remotePhoto({ id: "u1", timestamp: null, addedOn: 1000 }),
        remotePhoto({ id: "u2", timestamp: null, addedOn: 2000, type: "video" }),
        remotePhoto({ id: "uh", timestamp: null, hidden: true }),
        remotePhoto({ id: "ua", timestamp: null, archived: true }),
        remotePhoto({ id: "ut", timestamp: null, inTrashcan: true }),
      ]);
      expect((await undatedTimelineRows(t.db, { limit: 10 })).map((r) => r.remote_id)).toEqual(["u2", "u1"]);
      expect(await undatedTimelineCount(t.db)).toBe(2);
      const videos = { media: "videos", favorites: false, hideScreenshots: false, hideDocuments: false } as const;
      expect((await undatedTimelineRows(t.db, { limit: 10, filter: videos })).map((r) => r.remote_id)).toEqual(["u2"]);
      expect(await undatedTimelineCount(t.db, videos)).toBe(1);
    });

    it("leaves out an undated photo whose camera-roll copy the timeline already shows", async () => {
      await seedRemotePhotos(t.db, [remotePhoto({ id: "u1", imageHash: "shared", timestamp: null })]);
      await insertLocalAsset(t.db, { id: "L1", hash: "shared", createdAt: D(2024, 2, 2) });
      await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["L1"] });
      expect((await timelinePage(t.db, { limit: 10 })).rows.map((r) => r.local_id)).toEqual(["L1"]);
      expect(await undatedTimelineRows(t.db, { limit: 10 })).toEqual([]);
      expect(await undatedTimelineCount(t.db)).toBe(0);
    });
  });
});
