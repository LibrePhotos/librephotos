import { sql } from "drizzle-orm";
import { addFolderRoot, applyFileMetadata, upsertLooseFile, upsertWalkedFiles, type WalkedFile } from "../queries/library";
import {
  dayWindows,
  libraryMemories,
  libraryMemoryCountsSql,
  libraryMemoryCoverSql,
  libraryMemoryItemsSql,
  monthWindows,
  representativeDay,
} from "../queries/library-memories";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "/home/me/Pictures";
const root = { id: "root-1", path: ROOT };
const TODAY = new Date(2026, 11, 11, 15);

function walked(name: string, kind: WalkedFile["kind"] = "image"): WalkedFile {
  return { path: `${ROOT}/${name}`, folder: ROOT, name, size: 1000, mtimeMs: Date.UTC(2026, 0, 1), kind };
}

async function photo(t: TestDb, name: string, taken: string | null, over: { kind?: WalkedFile["kind"]; rating?: number } = {}) {
  await upsertWalkedFiles(t.db, root, [walked(name, over.kind)]);
  const takenMs = taken === null ? null : Date.parse(`${taken}Z`);
  await applyFileMetadata(t.db, [
    {
      path: `${ROOT}/${name}`,
      format: "JPEG",
      width: 400,
      height: 300,
      takenAt: taken,
      takenMs,
      camera: null,
      lens: null,
      lat: null,
      lon: null,
      rating: over.rating ?? null,
    },
  ]);
}

describe("library memories", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { id: "root-1", path: ROOT, title: "Pictures" }, 5);
  });
  afterEach(() => t.close());

  it("finds earlier years around this day, nearest year first, with a favourite still as cover", async () => {
    await photo(t, "a.jpg", "2024-12-10T09:00:00");
    await photo(t, "b.jpg", "2024-12-12T09:00:00", { rating: 5 });
    await photo(t, "c.mp4", "2024-12-12T10:00:00", { kind: "video", rating: 5 });
    await photo(t, "d.jpg", "2019-12-14T09:00:00");
    await photo(t, "e.jpg", "2019-12-20T09:00:00");
    await photo(t, "now.jpg", "2026-12-11T09:00:00");
    await photo(t, "undated.jpg", null);
    const memories = await libraryMemories(t.db, { today: TODAY });
    expect(memories.map((m) => [m.id, m.type, m.yearsAgo, m.count, m.date])).toEqual([
      ["years_ago-2024", "years_ago", 2, 3, "2024-12-10"],
      ["years_ago-2019", "years_ago", 7, 1, "2019-12-14"],
    ]);
    expect(memories[0]?.items.map((r) => r.name)).toEqual(["a.jpg", "b.jpg", "c.mp4"]);
    expect(memories[0]?.cover.name).toBe("b.jpg");
  });

  it("falls back to this month in earlier years, and leaves out loose files", async () => {
    await photo(t, "a.jpg", "2023-12-28T09:00:00");
    await upsertLooseFile(t.db, { ...walked("loose.jpg"), path: "/tmp/loose.jpg" });
    await t.db.run(sql`UPDATE local_asset SET taken_at = '2025-12-11T09:00:00', bucket_day = '2025-12-11' WHERE uri = '/tmp/loose.jpg'`);
    const memories = await libraryMemories(t.db, { today: TODAY });
    expect(memories.map((m) => [m.type, m.date, m.count])).toEqual([["month_years_ago", "2023-12-01", 1]]);
    expect(await libraryMemories(t.db, { today: TODAY, fallback: false })).toEqual([]);
  });

  it("caps the photos of a memory but counts them all", async () => {
    for (let i = 0; i < 5; i++) await photo(t, `p${i}.jpg`, `2025-12-11T0${i}:00:00`);
    const [memory] = await libraryMemories(t.db, { today: TODAY, size: 2 });
    expect(memory?.count).toBe(5);
    expect(memory?.items.map((r) => r.name)).toEqual(["p0.jpg", "p1.jpg"]);
  });

  it("picks the same cover whatever the size, from the whole window, and a video only when nothing else is there", async () => {
    await photo(t, "a.jpg", "2025-12-10T09:00:00");
    await photo(t, "b.mp4", "2025-12-11T09:00:00", { kind: "video", rating: 5 });
    await photo(t, "c.jpg", "2025-12-12T09:00:00", { rating: 4 });
    await photo(t, "d.jpg", "2025-12-13T09:00:00", { rating: 4 });
    await photo(t, "v.mp4", "2020-12-11T09:00:00", { kind: "video" });
    const small = await libraryMemories(t.db, { today: TODAY, size: 1 });
    const big = await libraryMemories(t.db, { today: TODAY, size: 200 });
    expect(small.map((m) => [m.id, m.cover.name, m.items.map((r) => r.name)])).toEqual([
      ["years_ago-2025", "c.jpg", ["a.jpg"]],
      ["years_ago-2020", "v.mp4", ["v.mp4"]],
    ]);
    expect(big.map((m) => m.cover.name)).toEqual(["c.jpg", "v.mp4"]);
  });

  it("has nothing without dated photos from earlier years", async () => {
    await photo(t, "now.jpg", "2026-12-11T09:00:00");
    expect(await libraryMemories(t.db, { today: TODAY })).toEqual([]);
  });

  it("reaches windows that cross into the first year of the library", async () => {
    const newYearsEve = new Date(2026, 11, 30, 15);
    await photo(t, "a.jpg", "2026-01-01T09:00:00");
    expect((await libraryMemories(t.db, { today: newYearsEve })).map((m) => [m.id, m.yearsAgo, m.count])).toEqual([
      ["years_ago-2025", 1, 1],
    ]);
    await t.db.run(sql`UPDATE local_asset SET taken_at = '2020-01-01T09:00:00', bucket_day = '2020-01-01'`);
    expect((await libraryMemories(t.db, { today: newYearsEve })).map((m) => [m.id, m.yearsAgo, m.date])).toEqual([
      ["years_ago-2019", 7, "2020-01-01"],
    ]);
  });

  it.each(["0001-01-01T00:00:00", "1000-12-11T00:00:00"])("still finds memories when a broken date puts one photo at %s", async (broken) => {
    await photo(t, "a.jpg", "2025-12-11T09:00:00");
    await photo(t, "broken.jpg", broken);
    expect((await libraryMemories(t.db, { today: TODAY })).map((m) => [m.id, m.count])).toEqual([["years_ago-2025", 1]]);
  });

  it("reads every window on the day index, without scanning the library", async () => {
    await photo(t, "a.jpg", "2024-12-10T09:00:00");
    const windows = dayWindows(TODAY, 2004, 3);
    const first = windows[0];
    if (first === undefined) throw new Error("no windows");
    for (const scope of [{ rootId: null }, { rootId: "root-1" }]) {
      for (const query of [
        libraryMemoryCountsSql(windows, scope),
        libraryMemoryCoverSql(first, scope),
        libraryMemoryItemsSql(first, scope, 30),
      ]) {
        const rows = await t.db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${query}`);
        const plan = rows.map((r) => r.detail).join(" | ");
        expect(plan).toMatch(/SEARCH la USING INDEX idx_local_asset_bucket_day \(bucket_day>\? AND bucket_day<\?\)/);
        expect(plan).not.toMatch(/SCAN la\b/);
      }
    }
  });

  it("builds windows and picks days the way the server does", () => {
    expect(dayWindows(new Date(2024, 1, 29), 2023, 3)).toEqual([
      { yearsAgo: 1, anchor: "2023-02-28", start: "2023-02-25", end: "2023-03-03" },
      { yearsAgo: 2, anchor: "2022-02-28", start: "2022-02-25", end: "2022-03-03" },
    ]);
    expect(monthWindows(new Date(2026, 1, 3), 2025)).toEqual([
      { yearsAgo: 1, anchor: "2025-02-01", start: "2025-02-01", end: "2025-02-28" },
      { yearsAgo: 2, anchor: "2024-02-01", start: "2024-02-01", end: "2024-02-29" },
    ]);
    expect(representativeDay(["2024-12-08", "2024-12-13"], "2024-12-11")).toBe("2024-12-13");
    expect(representativeDay(["2024-12-09", "2024-12-13"], "2024-12-11")).toBe("2024-12-09");
  });
});
