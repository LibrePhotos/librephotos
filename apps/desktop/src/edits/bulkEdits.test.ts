import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  ratings: new Map<string, number>(),
  dates: new Map<string, string | null>(),
  gps: new Map<string, { lat: number; lon: number } | null>(),
  gate: null as Promise<void> | null,
  writes: [] as { path: string; rating?: number; takenAt?: string; location?: { lat: number; lon: number } | null; outboxRows: number }[],
  countOutbox: (): number => 0,
  trashed: [] as string[],
  seen: [] as unknown[],
  failDb: false,
  failMeta: false,
  mtime: 2,
  md5: null as string | null,
  wroteFile: false,
  sidecars: new Map<string, string>(),
  refuse: new Set<string>(),
  sidecarMs: 41,
  extAfterWrite: false,
  target: "sidecar",
  targets: [] as string[],
  unread: new Set<string>(),
  hashing: null as Promise<void> | null,
  hashed: [] as string[],
  writtenSidecar: null as string | null,
}));

const storeOf = (path: string) => fake.sidecars.get(path) ?? path;

vi.mock("../db/database", async () => ({ db: (await import("../test/nodeDb")).sharedNodeDb().db }));
vi.mock("../db/live", () => ({ createLiveStore: () => ({ use: () => [null, () => undefined], clear: () => undefined }) }));
vi.mock("../ipc", () => ({
  inTauri: true,
  imageInfo: async (path: string) => ({
    path,
    modifiedMs: fake.mtime,
    sidecarMs: fake.sidecarMs,
    rating: fake.ratings.get(storeOf(path)) ?? 0,
    takenAt: fake.dates.has(storeOf(path)) ? fake.dates.get(storeOf(path)) : "2020-01-01T10:00:00",
    caption: null,
    keywords: [],
    gps: fake.gps.get(storeOf(path)) ?? null,
    sidecar: fake.sidecars.get(path) ?? null,
    writableInFile: /\.jpe?g$/i.test(path),
    durationMs: null,
    videoCodec: null,
    unread: fake.unread.has(path) ? "sidecar" : null,
  }),
  placesLookup: async () => [],
  writeMetadata: async (
    path: string,
    edits: { rating?: number; takenAt?: string; location?: { lat: number; lon: number } | null },
    target: string,
    seen: unknown,
  ) => {
    fake.seen.push(seen);
    fake.targets.push(target);
    fake.writes.push({ path, ...edits, outboxRows: fake.countOutbox() });
    const gate = fake.gate;
    if (gate) await gate;
    if (fake.refuse.has(path)) throw new Error("the file is open in another app");
    if (edits.rating !== undefined) fake.ratings.set(storeOf(path), edits.rating);
    if (edits.takenAt !== undefined) fake.dates.set(storeOf(path), edits.takenAt);
    if (edits.location !== undefined) fake.gps.set(storeOf(path), edits.location);
    const sidecarMs = fake.sidecarMs;
    if (fake.extAfterWrite) fake.sidecarMs++;
    return { modifiedMs: fake.mtime, sidecar: fake.writtenSidecar ?? `${path}.xmp`, sidecarMs, wroteFile: fake.wroteFile };
  },
  trashFile: async (path: string) => {
    if (path.includes("locked")) throw new Error("the file is open in another app");
    fake.trashed.push(path);
  },
}));
vi.mock("@librephotos/local-db", async importOriginal => {
  const real = await importOriginal<typeof import("@librephotos/local-db")>();
  return {
    ...real,
    setLocalAssetEdits: async (...args: Parameters<typeof real.setLocalAssetEdits>) => {
      if (fake.failDb) throw new Error("database is locked");
      return real.setLocalAssetEdits(...args);
    },
    setMeta: async (...args: Parameters<typeof real.setMeta>) => {
      if (fake.failMeta) throw new Error("database is locked");
      return real.setMeta(...args);
    },
  };
});
vi.mock("../db/seams", () => ({
  md5File: async (path: string) => {
    fake.hashed.push(path);
    if (fake.hashing) await fake.hashing;
    return fake.md5 ?? (path.endsWith("b.jpg") ? "b" : path.endsWith(".CR2") ? "d" : path.endsWith(".mp4") ? "c" : "a").repeat(32);
  },
  statPaths: async (paths: string[]) =>
    paths.map(path => ({
      path,
      folder: "/p",
      name: path.slice(3),
      size: 10,
      mtimeMs: fake.mtime,
      sidecarMs: fake.sidecarMs,
      kind: "image",
    })),
}));
vi.mock("../lib/infoCache", () => ({
  forgetInfo: () => undefined,
  errorText: (err: unknown) => (err instanceof Error ? err.message : String(err)),
}));
vi.mock("./settings", () => ({ loadSettings: async () => ({ metadataTarget: fake.target }) }));
vi.mock("../server/session", () => ({
  client: {},
  onSessionChange: () => () => undefined,
  signedInUser: () => 2,
  serverUrl: () => "https://x.example",
  accessToken: () => null,
  loadSession: async () => undefined,
}));
vi.mock("./serverSync", async importOriginal => {
  const real = await importOriginal<typeof import("./serverSync")>();
  return { ...real, wakeEditSync: () => undefined };
});

const { bulkEdit, bulkTrash, favoritePlan, locationChoice, locationPlan, ratingPlan, setDatePlan, shiftPlan } = await import("./bulkEdits");
const { BULK_WORKERS, PartialFailure, runBounded } = await import("../lib/runBounded");
const { savePhotoEdit, editableOf, inPhotoLane, earlierMd5s, onLateSyncProblem, trackedWrites, RESYNC_DELAYS_MS } =
  await import("./photoEdits");
const { setFileHashes, upsertLooseFile } = await import("@librephotos/local-db");
const { sharedNodeDb } = await import("../test/nodeDb");
const testDb = sharedNodeDb();
fake.countOutbox = () => Number(testDb.rows("SELECT count(*) AS n FROM outbox")[0]?.n ?? 0);

const file = (name: string) => ({ path: `/p/${name}`, name, size: 10, modifiedMs: 1, kind: "image" as const });

function deferred(): { promise: Promise<void>; resolve(): void } {
  let resolve = () => undefined as void;
  const promise = new Promise<void>(r => {
    resolve = r;
  });
  return { promise, resolve };
}

async function lateSyncs(path: string): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  await inPhotoLane(path, async () => undefined);
}

const allSent = () => vi.waitFor(() => expect(trackedWrites()).toBe(0), { timeout: 20_000 });

async function knownHash(path: string, md5: string): Promise<void> {
  const entry = { path, folder: "/p", name: path.slice(3), size: 10, mtimeMs: fake.mtime, sidecarMs: fake.sidecarMs, kind: "image" as const };
  await upsertLooseFile(testDb.db, entry);
  await setFileHashes(testDb.db, [{ path, md5 }], 2);
}

const outboxValues = () =>
  testDb
    .rows("SELECT payload FROM outbox ORDER BY id")
    .map(r => (JSON.parse(String(r.payload)) as { payload: { value: unknown } }).payload.value);
const dbDate = (path: string) => testDb.rows("SELECT taken_at FROM local_asset WHERE uri = ?", path)[0]?.taken_at;
const dbLocation = (path: string) =>
  testDb.rows("SELECT latitude, longitude, app_only_fields FROM local_asset WHERE uri = ?", path)[0];
const dbRating = (path: string) => testDb.rows("SELECT rating FROM local_asset WHERE uri = ?", path)[0]?.rating;

beforeEach(() => {
  fake.target = "sidecar";
  fake.targets = [];
  testDb.sqlite.exec("DELETE FROM outbox; DELETE FROM app_meta; DELETE FROM local_asset;");
  Object.assign(fake, {
    ratings: new Map(),
    dates: new Map(),
    gps: new Map(),
    gate: null,
    writes: [],
    trashed: [],
    seen: [],
    failDb: false,
    failMeta: false,
    mtime: 2,
    md5: null,
    wroteFile: false,
    sidecars: new Map(),
    refuse: new Set(),
    sidecarMs: 41,
    extAfterWrite: false,
    unread: new Set(),
    hashing: null,
    hashed: [],
    writtenSidecar: null,
  });
});

afterEach(allSent);

describe("runBounded", () => {
  it("never runs more than its workers at once, and reports every item", async () => {
    let running = 0;
    let most = 0;
    const progress: number[] = [];
    const result = await runBounded(
      [1, 2, 3, 4, 5, 6, 7],
      async n => {
        running++;
        most = Math.max(most, running);
        await new Promise(r => setTimeout(r, 1));
        running--;
        if (n === 3) throw new Error("three");
        return n % 2 === 0 ? "skipped" : "done";
      },
      { onProgress: p => progress.push(p.finished) },
    );
    expect(most).toBe(BULK_WORKERS);
    expect(result.done.sort()).toEqual([1, 5, 7]);
    expect(result.skipped.sort()).toEqual([2, 4, 6]);
    expect(result.failed).toEqual([{ item: 3, error: "three" }]);
    expect(progress).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(result.stopped).toBe(false);
  });

  it("stops starting new items when asked", async () => {
    let stop = false;
    const result = await runBounded(
      [1, 2, 3, 4, 5],
      async n => {
        if (n === 2) stop = true;
        return "done";
      },
      { workers: 1, shouldStop: () => stop },
    );
    expect(result.done).toEqual([1, 2]);
    expect(result.pending).toEqual([3, 4, 5]);
    expect(result.stopped).toBe(true);
  });

  it("keeps items that were written but not synced apart from failures", async () => {
    const result = await runBounded([1, 2], async n => {
      if (n === 1) throw new PartialFailure("written, not synced");
      throw new Error("refused");
    });
    expect(result.partial).toEqual([{ item: 1, error: "written, not synced" }]);
    expect(result.failed).toEqual([{ item: 2, error: "refused" }]);
    expect(result.pending).toEqual([]);
  });
});

function info(gps: { lat: number; lon: number } | null) {
  return {
    path: "/p/a.jpg",
    name: "a.jpg",
    size: 1,
    modifiedMs: 1,
    format: "JPEG",
    width: null,
    height: null,
    takenAt: null,
    cameraMake: null,
    cameraModel: null,
    lens: null,
    exposure: null,
    fNumber: null,
    iso: null,
    focalLength: null,
    gps,
    extra: [],
    rating: 0,
    caption: null,
    keywords: [],
    sidecar: null,
    sidecarMs: null,
    writableInFile: true,
    durationMs: null,
    videoCodec: null,
    unread: null,
  };
}

describe("edit plans", () => {
  const current = (rating: number, takenAt: string | null) =>
    editableOf(
      {
        path: "/p/a.jpg",
        name: "a.jpg",
        size: 1,
        modifiedMs: 1,
        format: "JPEG",
        width: null,
        height: null,
        takenAt,
        cameraMake: null,
        cameraModel: null,
        lens: null,
        exposure: null,
        fNumber: null,
        iso: null,
        focalLength: null,
        gps: null,
        extra: [],
        rating,
        caption: null,
        keywords: [],
        sidecar: null,
        sidecarMs: null,
        writableInFile: true,
        durationMs: null,
        videoCodec: null,
        unread: null,
      },
      null,
      4,
    );

  it("favourites like the viewer: up to the favourite rating, keeping a higher one; unfavourite clears it", () => {
    expect(favoritePlan(true)(current(2, null))).toEqual({ favorite: true, rating: 4 });
    expect(favoritePlan(true)(current(5, null))).toBeNull();
    expect(favoritePlan(false)(current(5, null))).toEqual({ favorite: false, rating: 0 });
    expect(favoritePlan(false)(current(3, null))).toBeNull();
  });

  it("rates only the photos whose rating differs", () => {
    expect(ratingPlan(3)(current(3, null))).toBeNull();
    expect(ratingPlan(0)(current(3, null))).toEqual({ rating: 0 });
    expect(ratingPlan(9)(current(3, null))).toEqual({ rating: 5 });
  });

  it("shifts only dated photos and sets every one", () => {
    expect(shiftPlan(-3600)(current(0, "2020-01-01T00:30:00"))).toEqual({ takenAt: "2019-12-31T23:30:00" });
    expect(shiftPlan(60)(current(0, null))).toBeNull();
    expect(() => shiftPlan(-86400)(current(0, "0001-01-01T00:00:00"))).toThrow();
    expect(setDatePlan("2021-01-01T00:00:00")(current(0, null))).toEqual({ takenAt: "2021-01-01T00:00:00" });
    expect(setDatePlan("2021-01-01T00:00:00")(current(0, "2021-01-01T00:00:00"))).toBeNull();
  });
});

describe("location edits", { timeout: 60_000 }, () => {
  const ZERMATT = { lat: 46.0207, lon: 7.7591 };

  it("sets a location only where it differs, or only on photos without one", () => {
    const at = (location: { lat: number; lon: number } | null) => ({ ...editableOf(info(location), null, 4) });
    expect(locationPlan(ZERMATT, false)(at(null))).toEqual({ location: ZERMATT });
    expect(locationPlan(ZERMATT, false)(at({ lat: 46.0207000001, lon: 7.7591 }))).toBeNull();
    expect(locationPlan(ZERMATT, false)(at({ lat: 1, lon: 2 }))).toEqual({ location: ZERMATT });
    expect(locationPlan(ZERMATT, true)(at({ lat: 1, lon: 2 }))).toBeNull();
  });

  it("waits for the count of located photos before it can overwrite any, and keeps them when the count fails", () => {
    expect(locationChoice(null, 5, false)).toMatchObject({ ready: false, mixed: false });
    expect(locationChoice(2, 5, true)).toEqual({ ready: true, located: 2, missing: 3, mixed: true, keepExisting: true, count: 3 });
    expect(locationChoice(2, 5, false)).toMatchObject({ keepExisting: false, count: 5 });
    expect(locationChoice(0, 5, false)).toMatchObject({ mixed: false, keepExisting: false, count: 5 });
    expect(locationChoice("failed", 5, false)).toMatchObject({ ready: true, keepExisting: true, count: 5 });
  });

  it("writes the location to the file and the library, and queues it for the server", async () => {
    const result = await bulkEdit([file("a.jpg"), file("b.jpg")], locationPlan(ZERMATT, true));
    expect(result.done).toHaveLength(2);
    expect(fake.writes.map(w => w.location)).toEqual([ZERMATT, ZERMATT]);
    expect(dbLocation("/p/a.jpg")).toMatchObject({ latitude: ZERMATT.lat, longitude: ZERMATT.lon });
    await allSent();
    expect(outboxValues()).toEqual([ZERMATT, ZERMATT]);
  });

  it("keeps a removed location removed in the app when only the sidecar could drop it", async () => {
    fake.gps.set("/p/a.jpg", ZERMATT);
    await savePhotoEdit(file("a.jpg"), { location: null });
    expect(fake.writes.map(w => w.location)).toEqual([null]);
    expect(dbLocation("/p/a.jpg")).toMatchObject({ latitude: null, longitude: null });
    expect(String(dbLocation("/p/a.jpg")?.app_only_fields)).toContain("location");
    await allSent();
    expect(outboxValues()).toEqual([null]);
  });

  it("lets the file speak for itself again once the location was removed from the photo file", async () => {
    fake.wroteFile = true;
    fake.gps.set("/p/a.jpg", ZERMATT);
    await savePhotoEdit(file("a.jpg"), { location: null });
    expect(String(dbLocation("/p/a.jpg")?.app_only_fields ?? "")).not.toContain("location");
  });
});

describe("bulk edits", { timeout: 60_000 }, () => {
  it("never asks to write into a video, whatever the setting", async () => {
    const video = { ...file("v.mp4"), kind: "video" as const };
    const picture = file("a.jpg");
    fake.target = "file";
    const saved = await savePhotoEdit(video, { rating: 4 });
    expect(saved.savedTo).toBe("sidecar");
    await savePhotoEdit(picture, { rating: 4 });
    expect(fake.targets).toEqual(["sidecar", "file"]);
    fake.target = "app";
    expect((await savePhotoEdit(video, { rating: 5 })).savedTo).toBe("app");
    expect(fake.targets).toHaveLength(2);
  });

  it("writes each picture and video through the same save as one edit", async () => {
    const video = { ...file("v.mp4"), kind: "video" as const };
    const result = await bulkEdit([file("a.jpg"), file("b.jpg"), video], ratingPlan(3));
    expect(result.done.map(f => f.name).sort()).toEqual(["a.jpg", "b.jpg", "v.mp4"]);
    expect(result.skipped).toEqual([]);
    expect(fake.ratings.get("/p/a.jpg")).toBe(3);
    expect(dbRating("/p/b.jpg")).toBe(3);
    expect(dbRating("/p/v.mp4")).toBe(3);
    await allSent();
    expect(outboxValues()).toEqual([3, 3, 3]);
  });

  it("runs a single edit and a bulk edit of the same picture one after the other, so file, library and server agree", async () => {
    const gate = deferred();
    fake.gate = gate.promise;
    const a = file("a.jpg");
    await knownHash(a.path, "a".repeat(32));
    const single = savePhotoEdit(a, { rating: 5 });
    const bulk = bulkEdit([a], ratingPlan(2));
    await vi.waitFor(() => expect(fake.writes).toHaveLength(1), { timeout: 20_000 });
    await new Promise(r => setTimeout(r, 20));
    expect(fake.writes).toHaveLength(1);
    fake.gate = null;
    gate.resolve();
    await Promise.all([single, bulk]);
    expect(fake.writes.map(w => [w.rating, w.outboxRows])).toEqual([
      [5, 0],
      [2, 1],
    ]);
    expect(fake.ratings.get(a.path)).toBe(2);
    expect(dbRating(a.path)).toBe(2);
    expect(outboxValues()).toEqual([2]);
  });

  it("reads the current value after a single edit waiting on the same picture", async () => {
    const gate = deferred();
    fake.gate = gate.promise;
    const a = file("a.jpg");
    const single = savePhotoEdit(a, { rating: 5 });
    const bulk = bulkEdit([a], favoritePlan(true));
    fake.gate = null;
    gate.resolve();
    await single;
    const result = await bulk;
    expect(result.skipped).toEqual([a]);
    expect(fake.writes).toHaveLength(1);
  });

  it("reports the pictures whose save failed and keeps going", async () => {
    fake.dates.set("/p/old.jpg", "0001-01-01T00:00:10");
    const result = await bulkEdit([file("old.jpg"), file("b.jpg")], shiftPlan(-3600));
    expect(result.done.map(f => f.name)).toEqual(["b.jpg"]);
    expect(result.failed.map(f => f.item.name)).toEqual(["old.jpg"]);
    expect(fake.dates.get("/p/b.jpg")).toBe("2020-01-01T09:00:00");
  });

  it("tells the file write what it read, so a picture changed meanwhile is refused; a single edit sends nothing", async () => {
    await bulkEdit([file("a.jpg")], ratingPlan(3));
    await savePhotoEdit(file("b.jpg"), { rating: 1 });
    expect(fake.seen).toEqual([{ modifiedMs: 2, sidecarMs: 41 }, null]);
  });

  it("reports a picture written to its file but not to the library apart, and finishes the sync later", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      fake.failDb = true;
      const a = file("a.jpg");
      const result = await bulkEdit([a], ratingPlan(3));
      expect(result.failed).toEqual([]);
      expect(result.partial.map(f => f.item.name)).toEqual(["a.jpg"]);
      expect(fake.ratings.get(a.path)).toBe(3);
      expect(outboxValues()).toEqual([]);
      fake.failDb = false;
      await vi.advanceTimersByTimeAsync(RESYNC_DELAYS_MS[0]);
      await lateSyncs(a.path);
      expect(dbRating(a.path)).toBe(3);
      expect(outboxValues()).toEqual([3]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops a late sync that a newer edit of the same field replaced", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      fake.failDb = true;
      const a = file("a.jpg");
      await bulkEdit([a], ratingPlan(3));
      fake.failDb = false;
      await savePhotoEdit(a, { rating: 5 });
      await vi.advanceTimersByTimeAsync(RESYNC_DELAYS_MS[0]);
      await lateSyncs(a.path);
      expect(fake.ratings.get(a.path)).toBe(5);
      expect(dbRating(a.path)).toBe(5);
      expect(outboxValues()).toEqual([5]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("records the MD5 a picture had before its write even when a newer save replaced the edit, keeping the newer save's MD5", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const a = file("a.jpg");
      fake.target = "file";
      fake.wroteFile = true;
      fake.failMeta = true;
      await bulkEdit([a], ratingPlan(3));
      fake.failMeta = false;
      fake.md5 = "c".repeat(32);
      await savePhotoEdit(a, { rating: 5 });
      await vi.advanceTimersByTimeAsync(RESYNC_DELAYS_MS[0]);
      await lateSyncs(a.path);
      const id = String(testDb.rows("SELECT id FROM local_asset WHERE uri = ?", a.path)[0]?.id);
      expect((await earlierMd5s(id)).sort()).toEqual(["a".repeat(32), "c".repeat(32)]);
      expect(trackedWrites()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shifts a sidecar two photos share once, and counts both as done", async () => {
    const raw = file("IMG_1.CR2");
    const jpg = file("IMG_1.JPG");
    fake.sidecars.set(raw.path, "/p/IMG_1.xmp");
    fake.sidecars.set(jpg.path, "/p/IMG_1.xmp");
    const result = await bulkEdit([raw, jpg], shiftPlan(3600));
    expect(fake.dates.get("/p/IMG_1.xmp")).toBe("2020-01-01T11:00:00");
    expect(result.done.map(f => f.name).sort()).toEqual(["IMG_1.CR2", "IMG_1.JPG"]);
    expect(fake.writes).toHaveLength(1);
    expect([dbDate(raw.path), dbDate(jpg.path)]).toEqual(["2020-01-01T11:00:00", "2020-01-01T11:00:00"]);
    await allSent();
    expect(outboxValues()).toEqual(["2020-01-01T11:00:00", "2020-01-01T11:00:00"]);
  });

  it.each([
    ["IMG_4.JPG", "IMG_4.MP4"],
    ["IMG_4.MP4", "IMG_4.JPG"],
    ["IMG_4.JPG", "IMG_4.jpeg"],
    ["IMG_4.jpeg", "IMG_4.JPG"],
  ])("writes into each photo file of a shared sidecar, shifted once: %s, %s", async (...names) => {
    fake.target = "file";
    const files = names.map(name => ({ ...file(name), kind: name.endsWith("MP4") ? ("video" as const) : ("image" as const) }));
    for (const f of files) fake.sidecars.set(f.path, "/p/IMG_4.xmp");
    const result = await bulkEdit(files, shiftPlan(3600), { workers: 1 });
    expect(result.done.map(f => f.name)).toEqual(names);
    const written = fake.writes.map((w, i) => [w.path, fake.targets[i], w.takenAt]);
    for (const f of files.filter(f => f.kind === "image")) expect(written).toContainEqual([f.path, "file", "2020-01-01T11:00:00"]);
    expect(fake.dates.get("/p/IMG_4.xmp")).toBe("2020-01-01T11:00:00");
    expect(files.map(f => dbDate(f.path))).toEqual(["2020-01-01T11:00:00", "2020-01-01T11:00:00"]);
  });

  it("says so when only the shared sidecar took the change, and leaves nothing to try again that would shift twice", async () => {
    fake.target = "file";
    const open = file("IMG_5.JPG");
    const free = file("IMG_5.jpeg");
    for (const f of [open, free]) fake.sidecars.set(f.path, "/p/IMG_5.xmp");
    fake.refuse.add(open.path);
    const result = await bulkEdit([open, free], shiftPlan(3600), { workers: 1 });
    expect(result.done.map(f => f.name)).toEqual(["IMG_5.jpeg"]);
    expect(result.failed).toEqual([]);
    expect(result.partial).toEqual([
      { item: open, error: "saved in the XMP sidecar, but not in the file itself (the file is open in another app)" },
    ]);
    expect(dbDate(open.path)).toBe("2020-01-01T11:00:00");
  });

  it("refuses to plan from details it could not read", async () => {
    fake.unread.add("/p/a.jpg");
    const result = await bulkEdit([file("a.jpg"), file("b.jpg")], shiftPlan(3600));
    expect(result.done.map(f => f.name)).toEqual(["b.jpg"]);
    expect(result.failed.map(f => f.error)).toEqual(["its details could not be read, so nothing was changed"]);
    expect(fake.writes.map(w => w.path)).toEqual(["/p/b.jpg"]);
  });

  it("writes before it hashes, sends the edit once the hash is known, and stores it", async () => {
    const gate = deferred();
    fake.hashing = gate.promise;
    const video = { ...file("v.mp4"), kind: "video" as const };
    const saved = await savePhotoEdit(video, { rating: 4 });
    expect(saved.serverQueued).toBe(false);
    expect(dbRating(video.path)).toBe(4);
    await savePhotoEdit(video, { keywords: ["sea"] }, []);
    await savePhotoEdit(video, { keywords: ["sea", "sun"] }, ["sea"]);
    expect(fake.writes).toHaveLength(3);
    expect(outboxValues()).toEqual([]);
    gate.resolve();
    await allSent();
    expect(fake.hashed).toEqual([video.path]);
    expect(outboxValues()).toEqual([4, { add: ["sea", "sun"], remove: [] }]);
    expect(testDb.rows("SELECT hash FROM local_asset WHERE uri = ?", video.path)).toEqual([{ hash: `${"c".repeat(32)}2` }]);
    await savePhotoEdit(video, { rating: 5 });
    expect(fake.hashed).toHaveLength(1);
  });

  it("hashes a photo before it writes, so closing the app does not lose its server edit", async () => {
    const photo = file("a.jpg");
    const gate = deferred();
    fake.hashing = gate.promise;
    const saving = savePhotoEdit(photo, { rating: 4 });
    await vi.waitFor(() => expect(fake.hashed).toEqual([photo.path]));
    expect(fake.writes).toEqual([]);
    gate.resolve();
    expect((await saving).serverQueued).toBe(true);
    expect(fake.writes).toHaveLength(1);
    expect(outboxValues()).toEqual([4]);
  });

  it("sends both videos of a shared sidecar that were edited while they were hashed", async () => {
    const gate = deferred();
    fake.hashing = gate.promise;
    const mov = { ...file("IMG_6.MOV"), kind: "video" as const };
    const mp4 = { ...file("IMG_6.mp4"), kind: "video" as const };
    fake.writtenSidecar = "/p/IMG_6.xmp";
    const told: string[] = [];
    const stop = onLateSyncProblem(text => told.push(text));
    await savePhotoEdit(mov, { rating: 2 });
    fake.sidecarMs++;
    await savePhotoEdit(mp4, { caption: "both" });
    gate.resolve();
    await allSent();
    stop();
    expect(told).toEqual([]);
    expect(outboxValues()).toEqual([2, "both"]);
  });

  it("does not give a photo the date written to its shared sidecar when another app wrote the sidecar since", async () => {
    const raw = file("IMG_3.CR2");
    const jpg = file("IMG_3.JPG");
    fake.sidecars.set(raw.path, "/p/IMG_3.xmp");
    fake.sidecars.set(jpg.path, "/p/IMG_3.xmp");
    fake.extAfterWrite = true;
    const result = await bulkEdit([raw, jpg], shiftPlan(3600), { workers: 1 });
    expect(fake.writes).toHaveLength(1);
    expect(result.done.map(f => f.name)).toEqual(["IMG_3.CR2"]);
    expect(result.skipped.map(f => f.name)).toEqual(["IMG_3.JPG"]);
    expect(dbDate(jpg.path)).not.toBe("2020-01-01T11:00:00");
  });

  it("counts a photo whose save failed as done when the photo sharing its sidecar shifted it, so a retry cannot shift twice", async () => {
    const jpg = file("IMG_2.JPG");
    const raw = file("IMG_2.CR2");
    fake.sidecars.set(raw.path, "/p/IMG_2.xmp");
    fake.sidecars.set(jpg.path, "/p/IMG_2.xmp");
    fake.refuse.add(jpg.path);
    const result = await bulkEdit([jpg, raw], shiftPlan(3600));
    expect(result.failed).toEqual([]);
    expect(result.done.map(f => f.name).sort()).toEqual(["IMG_2.CR2", "IMG_2.JPG"]);
    expect(fake.dates.get("/p/IMG_2.xmp")).toBe("2020-01-01T11:00:00");
    expect(dbDate(jpg.path)).toBe("2020-01-01T11:00:00");
  });

  it("drops a late sync when another app wrote the picture since, and says so", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const told: string[] = [];
    const stop = onLateSyncProblem(text => told.push(text));
    try {
      fake.failDb = true;
      const a = file("a.jpg");
      await bulkEdit([a], ratingPlan(3));
      fake.failDb = false;
      fake.mtime = 99;
      await vi.advanceTimersByTimeAsync(RESYNC_DELAYS_MS[0]);
      await lateSyncs(a.path);
      expect(dbRating(a.path)).not.toBe(3);
      expect(outboxValues()).toEqual([]);
      expect(told).toEqual(["a.jpg changed in another app before its edit was sent, so the other app's version is kept"]);
      expect(trackedWrites()).toBe(0);
    } finally {
      stop();
      vi.useRealTimers();
    }
  });

  it("tells the user when the last try to sync gives up", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const told: string[] = [];
    const stop = onLateSyncProblem(text => told.push(text));
    try {
      fake.failDb = true;
      const a = file("a.jpg");
      await bulkEdit([a], ratingPlan(3));
      for (const delay of RESYNC_DELAYS_MS) {
        await vi.advanceTimersByTimeAsync(delay);
        await lateSyncs(a.path);
      }
      expect(told).toEqual([
        "Couldn't send the edit of a.jpg to the library. It is saved; edit it again to send it",
      ]);
      expect(trackedWrites()).toBe(0);
    } finally {
      stop();
      fake.failDb = false;
      vi.useRealTimers();
    }
  });

  it("moves pictures to the trash one lane at a time, reporting the ones that could not be moved", async () => {
    const result = await bulkTrash([file("a.jpg"), file("locked.jpg"), file("c.jpg")]);
    expect(fake.trashed.sort()).toEqual(["/p/a.jpg", "/p/c.jpg"]);
    expect(result.failed).toEqual([{ item: file("locked.jpg"), error: "the file is open in another app" }]);
  });
});
