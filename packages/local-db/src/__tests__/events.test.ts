import {
  EVENT_GAP_MS,
  EVENT_WINDOW_MS,
  countLocalEventWork,
  eventTimeOfDay,
  localEventById,
  localEventPhotos,
  localEvents,
  localEventTitleParts,
  rebuildLocalEvents,
  type LocalEventRow,
} from "../queries/events";
import { addFolderRoot, applyFileMetadata, removeFolderRoot, removeLocalPaths, upsertWalkedFiles, type FileMetadata, type WalkedFile } from "../queries/library";
import { setLocalAssetEdits } from "../queries/local-edits";
import { applyPlaces, type PlaceNames } from "../queries/places";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "C:\\Pictures";
const root = { id: "root-1", path: ROOT };
const HOUR = 3_600_000;
const BASE = Date.UTC(2020, 0, 1, 12, 0, 0);

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 19);

function file(name: string): WalkedFile {
  return { path: `${ROOT}\\${name}`, folder: ROOT, name, size: 1000, mtimeMs: Date.UTC(2023, 0, 1), kind: "image" };
}

function meta(f: WalkedFile, ms: number | null, position: [number, number] | null = null): FileMetadata {
  return {
    path: f.path,
    format: "JPEG",
    width: 4000,
    height: 3000,
    takenAt: ms === null ? null : iso(ms),
    takenMs: ms,
    camera: null,
    cameraMake: null,
    cameraModel: null,
    lens: null,
    lat: position?.[0] ?? null,
    lon: position?.[1] ?? null,
  };
}

async function settle(t: TestDb): Promise<void> {
  while (await rebuildLocalEvents(t.db, 1)) {
    continue;
  }
}

async function addPhotos(t: TestDb, photos: readonly { name: string; at: number | null; position?: [number, number] }[]): Promise<void> {
  const files = photos.map((p) => file(p.name));
  await upsertWalkedFiles(t.db, root, files);
  await applyFileMetadata(
    t.db,
    photos.map((p, i) => {
      const f = files[i];
      if (f === undefined) throw new Error("missing file");
      return meta(f, p.at, p.position ?? null);
    })
  );
}

const atHours = (prefix: string, hours: readonly number[]) => hours.map((h, i) => ({ name: `${prefix}${i}.jpg`, at: BASE + h * HOUR }));

const shape = (rows: readonly LocalEventRow[]) =>
  rows.map((r) => ({ start: (r.start_at - BASE) / HOUR, end: (r.end_at - BASE) / HOUR, count: r.photo_count })).sort((a, b) => a.start - b.start);

describe("events on this computer", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...root, title: "Pictures", backup: false });
  });
  afterEach(() => t.close());

  it("starts a new event after a gap of 36 hours or more, as the server groups them", async () => {
    await addPhotos(t, atHours("a", [0, 1, 2, 38, 39, 74.99, 110.98]));
    await settle(t);
    expect(shape(await localEvents(t.db))).toEqual([
      { start: 0, end: 2, count: 3 },
      { start: 38, end: 110.98, count: 4 },
    ]);
  });

  it("puts photos exactly 36 hours apart into two events", async () => {
    await addPhotos(t, atHours("a", [0, 1, 37, 38]));
    await settle(t);
    expect(shape(await localEvents(t.db))).toEqual([
      { start: 0, end: 1, count: 2 },
      { start: 37, end: 38, count: 2 },
    ]);
    expect(EVENT_GAP_MS).toBe(36 * HOUR);
  });

  it("makes no event of a single photo, nor of undated files", async () => {
    await addPhotos(t, [
      { name: "alone.jpg", at: BASE },
      { name: "undated1.jpg", at: null },
      { name: "undated2.jpg", at: null },
      { name: "later.jpg", at: BASE + 100 * HOUR },
    ]);
    await settle(t);
    expect(await localEvents(t.db)).toEqual([]);
  });

  it("keeps the event when its first photo goes away (server #462)", async () => {
    await addPhotos(t, atHours("a", [0, 30, 60]));
    await settle(t);
    const [before] = await localEvents(t.db);
    await removeLocalPaths(t.db, [`${ROOT}\\a0.jpg`]);
    await settle(t);
    const after = await localEvents(t.db);
    expect(after).toHaveLength(1);
    expect(after[0]?.id).toBe(before?.id);
    expect(shape(after)).toEqual([{ start: 30, end: 60, count: 2 }]);
  });

  it("folds two events into the older one when new photos bridge them (server #462)", async () => {
    await addPhotos(t, [...atHours("a", [0, 1, 2]), ...atHours("b", [96, 97, 98])]);
    await settle(t);
    const ids = (await localEvents(t.db)).map((e) => e.id);
    expect(ids).toHaveLength(2);
    await addPhotos(t, atHours("bridge", [34, 66]));
    await settle(t);
    const merged = await localEvents(t.db);
    expect(shape(merged)).toEqual([{ start: 0, end: 98, count: 8 }]);
    expect(merged[0]?.id).toBe(Math.min(...ids));
  });

  it("splits an event when the photo bridging it leaves the library, keeping the id on the first part", async () => {
    await addPhotos(t, [...atHours("a", [0, 1]), { name: "bridge.jpg", at: BASE + 30 * HOUR }, ...atHours("b", [60, 61])]);
    await settle(t);
    const [whole] = await localEvents(t.db);
    await removeLocalPaths(t.db, [`${ROOT}\\bridge.jpg`]);
    await settle(t);
    const parts = await localEvents(t.db);
    expect(shape(parts)).toEqual([
      { start: 0, end: 1, count: 2 },
      { start: 60, end: 61, count: 2 },
    ]);
    expect(parts.find((e) => e.start_at === BASE)?.id).toBe(whole?.id);
  });

  it("moves a photo to another event when its date is changed", async () => {
    await addPhotos(t, [...atHours("a", [0, 1, 2]), ...atHours("b", [100, 101])]);
    await settle(t);
    await setLocalAssetEdits(t.db, `${ROOT}\\a2.jpg`, { takenAt: iso(BASE + 102 * HOUR) }, { appOnly: true });
    await settle(t);
    expect(shape(await localEvents(t.db))).toEqual([
      { start: 0, end: 1, count: 2 },
      { start: 100, end: 102, count: 3 },
    ]);
  });

  it("drops the events of a folder that is removed", async () => {
    await addPhotos(t, atHours("a", [0, 1]));
    await settle(t);
    expect(await localEvents(t.db)).toHaveLength(1);
    await removeFolderRoot(t.db, root.id);
    await settle(t);
    expect(await localEvents(t.db)).toEqual([]);
  });

  it("covers an event with its first photo and lists its photos oldest first", async () => {
    await addPhotos(t, atHours("a", [2, 0, 1]));
    await settle(t);
    const [event] = await localEvents(t.db);
    if (event === undefined) throw new Error("no event");
    expect(event.cover_uri).toBe(`${ROOT}\\a1.jpg`);
    expect((await localEventPhotos(t.db, event.id)).map((p) => p.name)).toEqual(["a1.jpg", "a2.jpg", "a0.jpg"]);
    expect((await localEventById(t.db, event.id))?.photo_count).toBe(3);
  });

  it("names an event after its two most frequent towns, and again when a place changes", async () => {
    const towns: Record<string, PlaceNames> = {
      A: { town: "A", subregion: "", region: "R", country: "C" },
      B: { town: "B", subregion: "", region: "R", country: "C" },
      D: { town: "D", subregion: "", region: "R", country: "C" },
    };
    const seq = ["A", "B", "A", "D", "B", "A"];
    await addPhotos(
      t,
      seq.map((_, i) => ({ name: `p${i}.jpg`, at: BASE + i * 60_000, position: [10 + i, 20] as [number, number] }))
    );
    await settle(t);
    expect(JSON.parse((await localEvents(t.db))[0]?.places ?? "")).toEqual([]);
    await applyPlaces(
      t.db,
      seq.map((town, i) => ({ id: `${ROOT}\\p${i}.jpg`, latitude: 10 + i, longitude: 20, place: towns[town] ?? null }))
    );
    expect(await countLocalEventWork(t.db)).toBeGreaterThan(0);
    await settle(t);
    expect(JSON.parse((await localEvents(t.db))[0]?.places ?? "")).toEqual(["A", "B"]);
  });

  it("works through dirty times far apart in several passes", async () => {
    const far = (n: number) => BASE + n * 2 * EVENT_WINDOW_MS;
    await addPhotos(t, [0, 1, 2].flatMap((n) => [{ name: `e${n}a.jpg`, at: far(n) }, { name: `e${n}b.jpg`, at: far(n) + HOUR }]));
    let passes = 0;
    while (await rebuildLocalEvents(t.db, 1)) passes++;
    expect(passes).toBeGreaterThan(0);
    expect((await localEvents(t.db)).map((e) => e.start_at).sort((a, b) => a - b)).toEqual([far(0), far(1), far(2)]);
    expect(await countLocalEventWork(t.db)).toBe(0);
    expect(await rebuildLocalEvents(t.db, 1)).toBe(false);
  });
});

describe("event title parts (api/models/album_auto.py)", () => {
  const at = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);
  const parts = (first: number, last = first, places: string[] = []) => localEventTitleParts({ start_at: first, end_at: last, places });

  it.each([
    [0, null],
    [3, "early_morning"],
    [4, "early_morning"],
    [5, "morning"],
    [11, "morning"],
    [12, "afternoon"],
    [17, "afternoon"],
    [18, "evening"],
    [23, "evening"],
  ])("hour %i is %s", (hour, key) => {
    expect(eventTimeOfDay(hour)).toBe(key);
  });

  it("reads the weekday and time of day off the first photo", () => {
    expect(parts(at(2022, 1, 3, 3))).toMatchObject({ weekday: 1, time_of_day: "early_morning", span_days: 0, weekend: false });
    expect(parts(at(2022, 1, 2, 0))).toMatchObject({ weekday: 7, time_of_day: null });
    expect(parts(at(2022, 1, 7, 17, 59))).toMatchObject({ weekday: 5, time_of_day: "afternoon" });
  });

  it("counts whole days between the first and the last photo", () => {
    expect(parts(at(2022, 1, 3, 8), at(2022, 1, 6, 8)).span_days).toBe(3);
    expect(parts(at(2022, 1, 3, 8), at(2022, 1, 5, 8)).span_days).toBe(2);
    expect(parts(at(2022, 1, 3, 8), at(2022, 1, 6, 7)).span_days).toBe(2);
  });

  it("calls Saturday to Sunday a weekend, but not one weekend day", () => {
    expect(parts(at(2022, 1, 8, 8), at(2022, 1, 9, 8)).weekend).toBe(true);
    expect(parts(at(2022, 1, 1, 8), at(2022, 1, 9, 8)).weekend).toBe(true);
    expect(parts(at(2022, 1, 8, 8), at(2022, 1, 8, 20)).weekend).toBe(false);
  });

  it("keeps the grouping date 11:59 before the first photo and the places it was given", () => {
    expect(parts(at(2022, 1, 3, 8), at(2022, 1, 3, 9), ["Paris"])).toMatchObject({ date: "2022-01-02", places: ["Paris"], people: [] });
    expect(localEventTitleParts({ start_at: at(2022, 1, 3, 14), end_at: at(2022, 1, 3, 15), places: '["Berlin","Paris"]' }).places).toEqual(["Berlin", "Paris"]);
    expect(localEventTitleParts({ start_at: at(2022, 1, 3, 14), end_at: at(2022, 1, 3, 15), places: "not json" }).places).toEqual([]);
  });
});
