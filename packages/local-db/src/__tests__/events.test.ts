import { sql } from "drizzle-orm";
import {
  EVENT_GAP_MS,
  EVENT_READ_LIMIT,
  countLocalEventWork,
  eventPhotoSql,
  eventTimeOfDay,
  localEventById,
  localEventPhotos,
  localEvents,
  localEventTitleParts,
  parseEventPlaces,
  rebuildLocalEvents,
  type LocalEventRow,
} from "../queries/events";
import { addFolderRoot, applyFileMetadata, removeFolderRoot, removeLocalPaths, upsertWalkedFiles, type FileMetadata, type WalkedFile } from "../queries/library";
import { setLocalAssetEdits } from "../queries/local-edits";
import { restoreLocalAssets, setLocalArchived, setLocalHidden, trashLocalAssets } from "../queries/local-flags";
import { applyPlaces, requestPlaceLookups, type PlaceNames } from "../queries/places";
import { storedStackLayout, writeStackLayout, type StackLayout } from "../queries/stacks";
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

async function settle(t: TestDb, limit = EVENT_READ_LIMIT): Promise<number> {
  let passes = 1;
  while (await rebuildLocalEvents(t.db, 1, limit)) passes++;
  return passes;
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

  it("reads a few photos per pass and carries a long event across passes", async () => {
    await addPhotos(t, atHours("a", [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 200, 201]));
    expect(await settle(t, 3)).toBeGreaterThan(2);
    const [long] = await localEvents(t.db).then((rows) => [...rows].sort((x, y) => x.start_at - y.start_at));
    expect(shape(await localEvents(t.db))).toEqual([
      { start: 0, end: 90, count: 10 },
      { start: 200, end: 201, count: 2 },
    ]);
    await setLocalAssetEdits(t.db, `${ROOT}\\a6.jpg`, { takenAt: iso(BASE + 61 * HOUR) }, { appOnly: true });
    await settle(t, 2);
    const after = await localEvents(t.db);
    expect(shape(after)).toEqual([
      { start: 0, end: 90, count: 10 },
      { start: 200, end: 201, count: 2 },
    ]);
    expect(after.find((e) => e.start_at === BASE)?.id).toBe(long?.id);
    expect(await countLocalEventWork(t.db)).toBe(0);
  });

  it.each([1, 2, EVENT_READ_LIMIT])("keeps both ids when a regrouped event meets two old ones, reading %i photos a pass", async (limit) => {
    await addPhotos(t, [...atHours("e", [0, 1]), { name: "bridge.jpg", at: BASE + 30 * HOUR }, ...atHours("f", [60, 61]), ...atHours("g", [100, 101])]);
    await settle(t, limit);
    const before = await localEvents(t.db);
    const first = before.find((e) => e.start_at === BASE)?.id;
    const second = before.find((e) => e.start_at === BASE + 100 * HOUR)?.id;
    expect(shape(before)).toEqual([
      { start: 0, end: 61, count: 5 },
      { start: 100, end: 101, count: 2 },
    ]);
    await removeLocalPaths(t.db, [`${ROOT}\\bridge.jpg`]);
    await addPhotos(t, [{ name: "between.jpg", at: BASE + 80 * HOUR }]);
    await settle(t, limit);
    const after = await localEvents(t.db);
    expect(shape(after)).toEqual([
      { start: 0, end: 1, count: 2 },
      { start: 60, end: 101, count: 5 },
    ]);
    expect(after.find((e) => e.start_at === BASE)?.id).toBe(first);
    expect(after.find((e) => e.start_at === BASE + 60 * HOUR)?.id).toBe(second);
  });

  it.each([1, 3])("keeps the id of an event a cut read holds one photo of, reading %i photos a pass", async (limit) => {
    await addPhotos(t, [...atHours("a", [0, 1, 2]), ...atHours("f", [300, 301, 302])]);
    await settle(t, limit);
    const before = await localEvents(t.db);
    t.sqlite.exec("UPDATE local_asset SET uri = NULL");
    t.sqlite.exec("UPDATE local_asset SET uri = 'C:\\Pictures\\' || name");
    await settle(t, limit);
    const after = await localEvents(t.db);
    expect(shape(after)).toEqual(shape(before));
    expect(after.map((e) => e.id).sort()).toEqual(before.map((e) => e.id).sort());
  });

  it("groups hidden and trashed photos like the server, but counts, covers and shows only the others", async () => {
    await addPhotos(t, [...atHours("a", [0, 1, 2]), { name: "bridge.jpg", at: BASE + 30 * HOUR }, ...atHours("b", [60, 61])]);
    await settle(t);
    const ids = async (names: string[]) =>
      (await t.db.all<{ id: string }>(sql`SELECT id FROM local_asset WHERE name IN (${sql.join(names.map((n) => sql`${n}`), sql`, `)}) ORDER BY name`)).map((r) => r.id);
    const [first] = await ids(["a0.jpg"]);
    const before = await localEvents(t.db);
    await setLocalHidden(t.db, await ids(["a0.jpg", "bridge.jpg"]), true);
    await trashLocalAssets(t.db, await ids(["b1.jpg"]));
    await setLocalArchived(t.db, await ids(["a1.jpg"]), true);
    await settle(t);
    const [event] = await localEvents(t.db);
    expect(event?.id).toBe(before[0]?.id);
    expect({ start: event?.start_at, end: event?.end_at, count: event?.photo_count }).toEqual({ start: BASE, end: BASE + 61 * HOUR, count: 3 });
    expect(event?.cover_id).not.toBe(first);
    expect((await localEventPhotos(t.db, event?.id ?? 0)).map((p) => p.name)).toEqual(["a1.jpg", "a2.jpg", "b0.jpg"]);
    await setLocalHidden(t.db, await ids(["a1.jpg", "a2.jpg", "b0.jpg"]), true);
    await settle(t);
    expect(await localEvents(t.db)).toEqual([]);
    await restoreLocalAssets(t.db, await ids(["b1.jpg"]));
    await setLocalHidden(t.db, await ids(["a0.jpg"]), false);
    await settle(t);
    const [back] = await localEvents(t.db);
    expect({ id: back?.id, count: back?.photo_count, cover: back?.cover_id }).toEqual({ id: before[0]?.id, count: 2, cover: first });
  });

  it("counts, covers and shows a stack once, like the timeline, even when its main picture is in another event", async () => {
    await addPhotos(t, [...atHours("s", [0, 1, 2, 3]), ...atHours("late", [100, 101])]);
    await settle(t);
    const id = async (name: string) => (await t.db.get<{ id: string }>(sql`SELECT id FROM local_asset WHERE name = ${name}`))?.id ?? "";
    const [s0, s1, s2, s3, late0, raw] = await Promise.all(["s0.jpg", "s1.jpg", "s2.jpg", "s3.jpg", "late0.jpg", "late1.jpg"].map(id));
    const view = async () =>
      Promise.all(
        (await localEvents(t.db)).map(async (e) => ({
          id: e.id,
          count: e.photo_count,
          cover: e.cover_id,
          photos: (await localEventPhotos(t.db, e.id)).map((p) => p.id),
        }))
      );
    const before = await view();
    const [late, early] = before;
    const stacked: StackLayout = { variants: [{ assetId: raw, mainId: s1 }], stacks: [{ id: "st", kind: "burst", primaryId: s1, members: [s0, s1, s2] }] };
    await writeStackLayout(t.db, await storedStackLayout(t.db), stacked);
    await settle(t);
    expect(await view()).toEqual([
      { id: late?.id, count: 1, cover: late0, photos: [late0] },
      { id: early?.id, count: 2, cover: s1, photos: [s1, s3] },
    ]);
    await setLocalHidden(t.db, [s1], true);
    await settle(t);
    expect(await view()).toEqual([
      { id: late?.id, count: 2, cover: late0, photos: [late0, raw] },
      { id: early?.id, count: 3, cover: s0, photos: [s0, s2, s3] },
    ]);
    await setLocalHidden(t.db, [s1], false);
    await writeStackLayout(t.db, await storedStackLayout(t.db), { variants: [], stacks: [] });
    await settle(t);
    expect(await view()).toEqual(before);
  });

  it.each([1, 2])("gives a group after a cut the old event the batch before dropped, reading %i photos a pass", async (limit) => {
    const DAY = 24 * HOUR;
    await addPhotos(t, [1, 2, 4, 5, 6, 7].map((d, i) => ({ name: `d${i}.jpg`, at: BASE + d * DAY })));
    await settle(t, limit);
    const before = await localEvents(t.db);
    t.sqlite.prepare("UPDATE local_asset SET created_at = ? WHERE name = 'd3.jpg'").run(BASE + 3 * DAY);
    await settle(t, limit);
    const after = await localEvents(t.db);
    expect(shape(after)).toEqual([
      { start: 24, end: 96, count: 4 },
      { start: 144, end: 168, count: 2 },
    ]);
    expect(after.find((e) => e.start_at === BASE + DAY)?.id).toBe(before.find((e) => e.start_at === BASE + DAY)?.id);
    expect(after.find((e) => e.start_at === BASE + 6 * DAY)?.id).toBe(before.find((e) => e.start_at === BASE + 4 * DAY)?.id);
  });

  it("keeps every group when an edit lands before a held open group", async () => {
    const DAY = 24 * HOUR;
    await addPhotos(t, [1, 2, 4, 5, 6, 7].map((d, i) => ({ name: `d${i}.jpg`, at: BASE + d * DAY })));
    await settle(t, 1);
    const before = await localEvents(t.db);
    await removeLocalPaths(t.db, [`${ROOT}\\d3.jpg`]);
    await rebuildLocalEvents(t.db, 1, 1);
    await addPhotos(t, [{ name: "d3.jpg", at: BASE + 4 * DAY }]);
    await settle(t, 1);
    const after = await localEvents(t.db);
    expect(shape(after)).toEqual([
      { start: 24, end: 48, count: 2 },
      { start: 96, end: 96, count: 2 },
      { start: 144, end: 168, count: 2 },
    ]);
    expect(after.find((e) => e.start_at === BASE + DAY)?.id).toBe(before.find((e) => e.start_at === BASE + DAY)?.id);
  });

  it("reads every photo of one time, so a cut never leaves an event with its first photo only", async () => {
    await addPhotos(t, [{ name: "first.jpg", at: BASE }, ...["s0", "s1", "s2", "s3", "s4"].map((name) => ({ name: `${name}.jpg`, at: BASE + HOUR }))]);
    await settle(t, 3);
    const [before] = await localEvents(t.db);
    t.sqlite.exec("UPDATE local_asset SET uri = NULL WHERE name = 'first.jpg'");
    t.sqlite.exec("UPDATE local_asset SET uri = 'C:\\Pictures\\first.jpg' WHERE name = 'first.jpg'");
    await settle(t, 3);
    const [after] = await localEvents(t.db);
    expect(after?.id).toBe(before?.id);
    expect(after?.photo_count).toBe(6);
  });

  it("names an event after towns only, and a fresh place lookup marks nothing", async () => {
    await addPhotos(t, [0, 1].map((i) => ({ name: `p${i}.jpg`, at: BASE + i * HOUR, position: [10 + i, 20] as [number, number] })));
    await applyPlaces(t.db, [0, 1].map((i) => ({ id: `${ROOT}\\p${i}.jpg`, latitude: 10 + i, longitude: 20, place: { town: "", subregion: "S", region: "R", country: "C" } })));
    await settle(t);
    expect(JSON.parse((await localEvents(t.db))[0]?.places ?? "")).toEqual([]);
    await requestPlaceLookups(t.db);
    expect(await countLocalEventWork(t.db)).toBe(0);
  });

  it("matches the server's grouping, and the ids of one full rebuild, after any changes, whatever the number read per pass", async () => {
    const unit = 12 * HOUR;
    t.sqlite.prepare("INSERT INTO local_album (id, source, path) VALUES ('other', 'folder', 'D:\\Other')").run();
    const add = t.sqlite.prepare("INSERT INTO local_asset (id, created_at, taken_at, uri, latitude, longitude, geocoded_lat, geocoded_lon, place_town) VALUES (?, ?, ?, ?, 1, 1, 1, 1, ?)");
    const link = t.sqlite.prepare("INSERT OR IGNORE INTO local_album_asset (album_id, asset_id) VALUES (?, ?)");
    const move = t.sqlite.prepare("UPDATE local_asset SET created_at = ? WHERE id = ?");
    const rename = t.sqlite.prepare("UPDATE local_asset SET place_town = ? WHERE id = ?");
    const drop = t.sqlite.prepare("DELETE FROM local_asset WHERE id = ?");
    const unlink = t.sqlite.prepare("DELETE FROM local_album_asset WHERE asset_id = ?");
    const undate = t.sqlite.prepare("UPDATE local_asset SET taken_at = CASE WHEN taken_at IS NULL THEN 'x' ELSE NULL END WHERE id = ?");
    const hide = t.sqlite.prepare("UPDATE local_asset SET hidden = 1 - hidden WHERE id = ?");
    const trash = t.sqlite.prepare("UPDATE local_asset SET trashed_at = CASE WHEN trashed_at IS NULL THEN 1 END WHERE id = ?");
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % n;
    };
    const expected = async () => {
      const rows = await t.db.all<{ at: number; town: string | null; shown: number }>(
        sql`SELECT la.created_at AS at, la.place_town AS town, CASE WHEN la.hidden = 0 AND la.trashed_at IS NULL THEN 1 ELSE 0 END AS shown
            FROM local_asset la WHERE ${eventPhotoSql()} ORDER BY la.created_at`
      );
      const groups: { at: number; town: string | null; shown: number }[][] = [];
      for (const row of rows) {
        const last = groups[groups.length - 1];
        const prev = last?.[last.length - 1];
        if (last !== undefined && prev !== undefined && row.at - prev.at < EVENT_GAP_MS) last.push(row);
        else groups.push([row]);
      }
      return groups
        .filter((g) => g.length >= 2)
        .map((g) => ({ start: g[0]?.at, end: g[g.length - 1]?.at, count: g.filter((r) => r.shown === 1).length, towns: [...new Set(g.map((r) => r.town).filter((x) => x !== null))].sort() }));
    };
    const stored = () => t.db.all<{ id: number; start_at: number; end_at: number }>(
      sql`SELECT id, start_at, end_at FROM local_event WHERE id NOT IN (SELECT event_id FROM local_event_open) ORDER BY start_at`
    );
    const actual = async () =>
      (await localEvents(t.db))
        .map((e) => ({ start: e.start_at, end: e.end_at, count: e.photo_count, towns: parseEventPlaces(e.places).sort() }))
        .sort((a, b) => a.start - b.start);
    const ids: string[] = [];
    for (let step = 0; step < 400; step++) {
      const op = rnd(12);
      if (op < 4 || ids.length === 0) {
        const id = `r${step}`;
        ids.push(id);
        add.run(id, BASE + rnd(60) * unit, rnd(10) === 0 ? null : "x", `u${step}`, rnd(2) === 0 ? "A" : null);
        link.run(rnd(4) === 0 ? "other" : root.id, id);
      } else {
        const id = ids[rnd(ids.length)] ?? "";
        if (op < 6) move.run(BASE + rnd(60) * unit, id);
        else if (op === 6) rename.run(rnd(2) === 0 ? "B" : null, id);
        else if (op === 7) undate.run(id);
        else if (op === 8) unlink.run(id);
        else if (op === 9) hide.run(id);
        else if (op === 10) trash.run(id);
        else drop.run(id);
      }
      if (rnd(8) === 0) {
        const old = await stored();
        await settle(t, [1, 2, 3, EVENT_READ_LIMIT][rnd(4)]);
        const got = await actual();
        const all = (await expected()).map((g) => ({ ...g, towns: g.towns.slice(0, 2) }));
        const want = all.filter((g) => g.count > 0);
        let last: number | null = null;
        const ids = all.map((g) => {
          const meet = old.filter((o) => o.end_at >= (g.start ?? 0) && o.start_at <= (g.end ?? 0)).sort((a, b) => a.end_at - b.end_at);
          const first = meet[0]?.id ?? null;
          const id = first === null ? null : first !== last ? first : (meet[1]?.id ?? null);
          if (id !== null) last = id;
          return id;
        });
        const now = await stored();
        expect(now.map((e) => (old.some((o) => o.id === e.id) ? e.id : "new"))).toEqual(ids.map((id) => id ?? "new"));
        expect(got.map(({ start, end, count }) => ({ start, end, count }))).toEqual(want.map(({ start, end, count }) => ({ start, end, count })));
        expect(got.map((g) => g.towns)).toEqual(want.map((g) => g.towns));
      }
    }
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
