import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Entry = { path: string; folder: string; name: string; size: number; mtimeMs: number; sidecarMs: number | null; kind: "image" | "raw" | "video" };
type Changes = {
  root: string;
  created: Entry[];
  modified: Entry[];
  removed: string[];
  renamed: { from: string; to: string; dir: boolean }[];
  rescan: boolean;
};
type Meta = {
  path: string;
  format: string;
  width: number | null;
  height: number | null;
  takenAt: string | null;
  takenMs: number | null;
  cameraMake: null;
  cameraModel: null;
  camera: null;
  lens: null;
  lat: number | null;
  lon: number | null;
  rating: number | null;
  caption: string | null;
  keywords: string[];
  unread?: "file" | "sidecar" | null;
};

const fake = vi.hoisted(() => {
  const disk = new Map<string, Entry>();
  const state: {
    handler: ((c: Changes) => void) | null;
    walk: ((root: string, onBatch: (files: Entry[]) => void | Promise<void>) => Promise<number>) | null;
    readMetadata: ((paths: string[]) => Promise<(Meta | null)[]>) | null;
    md5: ((path: string) => Promise<string>) | null;
    watched: string[];
    dirMtime: Map<string, number>;
    sent: string[];
    lookup: ((points: { lat: number; lon: number }[]) => Promise<unknown[]>) | null;
    placesVersion: string;
    asked: { path: string; md5: boolean; phash: boolean }[];
    embed: ((items: { id: string; path: string; embedding: string | null }[]) => Promise<unknown>) | null;
    read: ((items: { id: string; path: string }[]) => Promise<unknown>) | null;
  } = {
    handler: null,
    walk: null,
    readMetadata: null,
    md5: null,
    watched: [],
    dirMtime: new Map(),
    sent: [],
    lookup: null,
    placesVersion: "GeoNames 1",
    asked: [],
    embed: null,
    read: null,
  };
  return { disk, state };
});

vi.mock("../db/database", async () => ({ db: (await import("../test/nodeDb")).sharedNodeDb().db, hub: { watch: () => () => undefined } }));
vi.mock("../ipc", () => ({
  inTauri: true,
  placesLookup: (points: { lat: number; lon: number }[]) =>
    fake.state.lookup ? fake.state.lookup(points) : Promise.resolve(points.map(() => null)),
  placesVersion: () => Promise.resolve(fake.state.placesVersion),
  smartInfo: () => Promise.resolve({ model: "openclip_vitb32", thingsVersion: "t1" }),
  smartEmbed: (items: { id: string; path: string; embedding: string | null }[]) =>
    fake.state.embed ? fake.state.embed(items) : Promise.reject(new Error("no runtime")),
  textModel: () => Promise.resolve("ppocrv6_small"),
  textRead: (items: { id: string; path: string }[]) => (fake.state.read ? fake.state.read(items) : Promise.reject(new Error("no runtime"))),
}));
vi.mock("../db/seams", () => {
  const under = (root: string) => [...fake.disk.values()].filter(e => e.path.startsWith(`${root}/`));
  return {
    walkRoot: async (
      root: string,
      onBatch: (files: Entry[]) => void | Promise<void>,
      opts: {
        since?: Readonly<Record<string, number>>;
        onDirs?: (dirs: { path: string; mtimeMs: number; skipped: boolean }[]) => void;
      } = {},
    ) => {
      if (fake.state.walk) return fake.state.walk(root, onBatch);
      const all = under(root);
      const dirs = [...new Set([root, ...all.map(e => e.folder)])].map(path => {
        const mtimeMs = fake.state.dirMtime.get(path) ?? 1;
        return { path, mtimeMs, skipped: opts.since?.[path] === mtimeMs };
      });
      opts.onDirs?.(dirs);
      const files = all.filter(e => !dirs.some(d => d.skipped && d.path === e.folder));
      fake.state.sent.push(...files.map(f => f.path));
      if (files.length > 0) await onBatch(files);
      return files.length;
    },
    watchRoot: async (root: string) => {
      fake.state.watched.push(root);
      return root;
    },
    unwatchRoot: async () => true,
    readMetadata: (paths: string[]) =>
      fake.state.readMetadata ? fake.state.readMetadata(paths) : Promise.resolve(paths.map(() => null)),
    statPaths: async (paths: string[]) =>
      paths.map(p => [...fake.disk.values()].find(e => e.path.toLowerCase() === p.toLowerCase()) ?? null),
    fingerprintFile: async (path: string, wants: { md5: boolean; phash: boolean }) => {
      fake.state.asked.push({ path, ...wants });
      return {
        md5: wants.md5 ? await (fake.state.md5 ? fake.state.md5(path) : Promise.resolve("f".repeat(32))) : null,
        md5Error: null,
        md5Retry: false,
        phash: wants.phash ? "0000000000000000" : null,
        phashError: null,
        phashRetry: false,
      };
    },
    onFsChanged: (h: (c: Changes) => void) => {
      fake.state.handler = h;
      return () => undefined;
    },
  };
});

Object.assign(globalThis, {
  window: globalThis,
  localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
});

const { addRoot, afterQuiet, lossBackoff, onLibraryProgress, placesChanged, renameForNewPlaceData, rootOf, safetyWalk, setLibraryAccount, stackPass, startLibrary } =
  await import("./indexer");
const { addFolderRoot, localTimelinePage, setLocalAssetEdits, upsertWalkedFiles } = await import("@librephotos/local-db");
const smart = await import("../smart/state");
const { settle, sharedNodeDb } = await import("../test/nodeDb");
const { db, rows } = sharedNodeDb();

function entry(path: string, size = 100, mtimeMs = 1000, sidecarMs: number | null = null): Entry {
  const cut = path.lastIndexOf("/");
  return { path, folder: path.slice(0, cut), name: path.slice(cut + 1), size, mtimeMs, sidecarMs, kind: "image" };
}

function gate() {
  let open: () => void = () => undefined;
  const wait = new Promise<void>(r => (open = r));
  return { wait, open: () => open() };
}

function emit(c: Partial<Changes> & { root: string }): void {
  const handler = fake.state.handler;
  if (!handler) throw new Error("startLibrary has not registered its fs://changed handler");
  handler({ created: [], modified: [], removed: [], renamed: [], rescan: false, ...c });
}

const inDb = (uri: string) => rows("SELECT * FROM local_asset WHERE uri = ?", uri);

const md5Of = (path: string) =>
  [...path]
    .map(c => c.charCodeAt(0).toString(16))
    .join("")
    .slice(-32)
    .padStart(32, "0");

function meta(path: string, rating: number): Meta {
  return {
    path,
    format: "jpeg",
    width: 1,
    height: 1,
    takenAt: null,
    takenMs: null,
    cameraMake: null,
    cameraModel: null,
    camera: null,
    lens: null,
    lat: null,
    lon: null,
    rating,
    caption: null,
    keywords: [],
  };
}

describe("library indexer against the disk", { timeout: 60_000 }, () => {
  it("keeps a file the watcher added back while the walk's gone-sweep ran", async () => {
    const a = "/s2/a.jpg";
    fake.disk.set(a, entry(a));
    await addFolderRoot(db, { id: "r2", path: "/s2", title: "s2" });
    await upsertWalkedFiles(db, { id: "r2", path: "/s2" }, [entry(a)]);
    const started = gate();
    const list = gate();
    const listed = gate();
    const end = gate();
    fake.state.walk = async (root, onBatch) => {
      started.open();
      await list.wait;
      const files = [...fake.disk.values()].filter(e => e.path.startsWith(`${root}/`));
      listed.open();
      await end.wait;
      if (files.length > 0) await onBatch(files);
      return files.length;
    };
    startLibrary();
    await started.wait;
    fake.disk.delete(a);
    emit({ root: "/s2", removed: [a] });
    await settle();
    list.open();
    await listed.wait;
    fake.disk.set(a, entry(a, 100, 1000));
    emit({ root: "/s2", created: [entry(a, 100, 1000)] });
    await settle();
    expect(inDb(a)).toHaveLength(1);
    end.open();
    await settle();
    fake.state.walk = null;
    expect(fake.disk.has(a)).toBe(true);
    expect(inDb(a)).toHaveLength(1);
  });

  it("does not bring back a deleted file from a walk batch read before the deletion", async () => {
    const a = "/s1/a.jpg";
    fake.disk.set(a, entry(a));
    const listed = gate();
    const release = gate();
    fake.state.walk = async (root, onBatch) => {
      const files = [...fake.disk.values()].filter(e => e.path.startsWith(`${root}/`));
      listed.open();
      await release.wait;
      if (files.length > 0) await onBatch(files);
      return files.length;
    };
    await addRoot("/s1");
    await listed.wait;
    fake.disk.delete(a);
    emit({ root: "/s1", removed: [a] });
    await settle();
    release.open();
    await settle();
    fake.state.walk = null;
    expect(inDb(a)).toHaveLength(0);
  });

  it("applies fs://changed batches in order, so a create does not overtake a later remove", async () => {
    await addRoot("/s3");
    await settle();
    const a = "/s3/a.jpg";
    fake.disk.set(a, entry(a));
    emit({ root: "/s3", removed: ["/s3/old.jpg"], created: [entry(a)] });
    fake.disk.delete(a);
    emit({ root: "/s3", removed: [a] });
    await settle();
    expect(inDb(a)).toHaveLength(0);
  });

  it("keeps a photo's row and its app-only edits when a temp file is renamed over it", async () => {
    const a = "/s4/a.jpg";
    fake.disk.set(a, entry(a));
    await addRoot("/s4");
    await settle();
    await setLocalAssetEdits(db, a, { rating: 5, caption: "kept only in the app" }, { appOnly: true });
    fake.disk.set(a, entry(a, 120, 2000));
    emit({ root: "/s4", renamed: [{ from: `${a}.lpview-tmp`, to: a, dir: false }] });
    await settle();
    const [row] = inDb(a);
    expect(row).toMatchObject({ rating: 5, caption: "kept only in the app", size_bytes: 120, modified_at: 2000 });
  });

  it("indexes a file written under a temporary name and renamed to .jpg", async () => {
    const b = "/s4/b.jpg";
    fake.disk.set(b, entry(b));
    emit({ root: "/s4", renamed: [{ from: `${b}.crdownload`, to: b, dir: false }] });
    await settle();
    expect(inDb(b)).toHaveLength(1);
  });

  it("reads the metadata again when the file changed while it was being read", async () => {
    const a = "/s6/a.jpg";
    fake.disk.set(a, entry(a, 100, 1000));
    const ratingOnDisk = new Map<string, number>([[a, 1]]);
    const reading = gate();
    const answer = gate();
    let first = true;
    const read = (paths: string[]) => paths.map(p => (ratingOnDisk.has(p) ? meta(p, ratingOnDisk.get(p) ?? 0) : null));
    fake.state.readMetadata = async paths => {
      if (first && paths.includes(a)) {
        first = false;
        const snapshot = read(paths);
        reading.open();
        await answer.wait;
        return snapshot;
      }
      return read(paths);
    };
    await addRoot("/s6");
    await reading.wait;
    fake.disk.set(a, entry(a, 200, 2000));
    ratingOnDisk.set(a, 3);
    emit({ root: "/s6", modified: [entry(a, 200, 2000)] });
    await settle();
    answer.open();
    await settle();
    fake.state.readMetadata = null;
    expect(inDb(a)[0]).toMatchObject({ modified_at: 2000, meta_state: "done", rating: 3 });
  });

  it("reads a video again later when its drive was gone, without asking over and over", async () => {
    const a = "/s60/a.mp4";
    fake.disk.set(a, { ...entry(a), kind: "video" });
    let plugged = false;
    let asked = 0;
    fake.state.readMetadata = async paths =>
      paths.map(p => {
        if (p === a) asked++;
        return { ...meta(p, 4), unread: plugged ? null : "file" };
      });
    const soon = (check: () => void) => vi.waitFor(check, { timeout: 20_000 });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await addRoot("/s60");
      await soon(() => expect(inDb(a)[0]).toMatchObject({ meta_state: "retry", rating: null }));
      expect(asked).toBe(1);
      await vi.advanceTimersByTimeAsync(60_000);
      await soon(() => expect(asked).toBe(2));
      await soon(() => expect(inDb(a)[0]).toMatchObject({ meta_state: "retry" }));
      plugged = true;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(asked).toBe(2);
      await vi.advanceTimersByTimeAsync(60_000);
      await soon(() => expect(inDb(a)[0]).toMatchObject({ meta_state: "done", rating: 4 }));
      expect(asked).toBe(3);
    } finally {
      vi.useRealTimers();
      fake.state.readMetadata = null;
    }
  });

  it("reads the waiting files as soon as a folder that was gone can be walked again", async () => {
    const a = "/s61/a.mp4";
    fake.disk.set(a, { ...entry(a), kind: "video" });
    let plugged = false;
    let asked = 0;
    fake.state.readMetadata = async paths =>
      paths.map(p => {
        if (p === a) asked++;
        return { ...meta(p, 4), unread: plugged ? null : "file" };
      });
    const soon = (check: () => void) => vi.waitFor(check, { timeout: 20_000 });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const root = await addRoot("/s61");
      await soon(() => expect(inDb(a)[0]).toMatchObject({ meta_state: "retry" }));
      await safetyWalk(root);
      expect(asked).toBe(1);
      fake.state.walk = async () => Promise.reject(new Error("the drive is gone"));
      await safetyWalk(root);
      fake.state.walk = null;
      plugged = true;
      await safetyWalk(root);
      await soon(() => expect(inDb(a)[0]).toMatchObject({ meta_state: "done", rating: 4 }));
      expect(asked).toBe(2);
    } finally {
      vi.useRealTimers();
      fake.state.readMetadata = null;
      fake.state.walk = null;
    }
  });

  it("names the files it reads in the database while it reads them, and nothing once it is idle", async () => {
    const a = "/s62/a.jpg";
    fake.disk.set(a, entry(a));
    const marker = () => rows("SELECT value FROM app_meta WHERE key = 'desktop_meta_reading'")[0]?.value;
    let during: unknown = null;
    fake.state.readMetadata = async paths => {
      if (paths.includes(a)) during = marker();
      return paths.map(p => meta(p, 1));
    };
    await addRoot("/s62");
    await settle();
    fake.state.readMetadata = null;
    expect(JSON.parse(String(during))).toEqual({ paths: [a], alone: false, suspects: [], ends: {} });
    expect(marker()).toBe("");
  });

  it("hashes the file again when it changed while it was being hashed", async () => {
    const a = "/s7/a.jpg";
    fake.disk.set(a, entry(a, 100, 1000));
    const hashing = gate();
    const answer = gate();
    let first = true;
    fake.state.md5 = async path => {
      if (first && path === a) {
        first = false;
        hashing.open();
        await answer.wait;
        return "1".repeat(32);
      }
      return path === a ? "2".repeat(32) : "f".repeat(32);
    };
    await setLibraryAccount({ url: "https://photos.example", userId: 7 });
    await addRoot("/s7");
    await hashing.wait;
    fake.disk.set(a, entry(a, 200, 2000));
    emit({ root: "/s7", modified: [entry(a, 200, 2000)] });
    await settle();
    answer.open();
    await settle();
    fake.state.md5 = null;
    expect(inDb(a)[0]).toMatchObject({ modified_at: 2000, hash: `${"2".repeat(32)}7` });
  });

  it("fingerprints files without a server and stacks RAW+JPEG pairs and bursts", async () => {
    await setLibraryAccount(null);
    fake.state.md5 = async p => (p.includes("BURST") ? md5Of(p) : "f".repeat(32));
    const files = ["/s9/IMG_1.jpg", "/s9/IMG_1.CR3", "/s9/IMG_20151009_143426_BURST1.jpg", "/s9/IMG_20151009_143426_BURST2.jpg"];
    for (const f of files) fake.disk.set(f, { ...entry(f), kind: f.endsWith(".CR3") ? "raw" : "image" });
    await addRoot("/s9");
    await settle();
    fake.state.md5 = null;
    expect(inDb(files[0] ?? "")[0]).toMatchObject({ md5: "f".repeat(32), phash: "0000000000000000", hash: null });
    await stackPass();
    const stacked = rows("SELECT asset_id FROM local_stack_member ORDER BY asset_id");
    expect(stacked.map(r => r.asset_id)).toEqual([files[2], files[3]]);
    expect(rows("SELECT asset_id, main_id FROM local_variant")).toEqual([{ asset_id: files[1], main_id: files[0] }]);
    await setLibraryAccount({ url: "https://photos.example", userId: 7 });
    await settle();
    expect(inDb(files[0] ?? "")[0]).toMatchObject({ hash: `${"f".repeat(32)}7` });
  });

  it("keeps a Live Photo video, a PNG twin and a favourite burst frame in their views", async () => {
    await setLibraryAccount(null);
    const burst = (n: number) => `/s11/IMG_20151009_143426_BURST${n}.jpg`;
    const files = ["/s11/IMG_1.HEIC", "/s11/IMG_1.MOV", "/s11/IMG_2.jpg", "/s11/IMG_2.png", burst(1), burst(2), burst(3)];
    for (const f of files) fake.disk.set(f, { ...entry(f), kind: f.endsWith(".MOV") ? "video" : "image" });
    fake.state.readMetadata = async paths => paths.map(p => meta(p, p === burst(1) ? 5 : 0));
    fake.state.md5 = async p => md5Of(p);
    await addRoot("/s11");
    await settle();
    fake.state.readMetadata = null;
    fake.state.md5 = null;
    await stackPass();
    expect(rows("SELECT asset_id FROM local_variant WHERE asset_id LIKE '/s11/%'")).toEqual([]);
    const names = async (view: "all" | "videos" | "favorites") =>
      (await localTimelinePage(db, { view, limit: 50, cursor: null })).rows.flatMap(r => (r.uri?.startsWith("/s11/") ? [r.uri] : [])).sort();
    expect(await names("all")).toEqual(["/s11/IMG_1.HEIC", "/s11/IMG_1.MOV", "/s11/IMG_2.jpg", "/s11/IMG_2.png", burst(2)]);
    expect(await names("videos")).toEqual(["/s11/IMG_1.MOV"]);
    expect(await names("favorites")).toEqual([burst(1)]);
  });

  it("hashes for the backup before it decodes pictures while signed in", async () => {
    await setLibraryAccount({ url: "https://photos.example", userId: 7 });
    const files = ["/s10/a.jpg", "/s10/b.jpg"];
    for (const f of files) fake.disk.set(f, entry(f));
    fake.state.asked = [];
    await addRoot("/s10");
    await settle();
    const mine = fake.state.asked.filter(a => a.path.startsWith("/s10/"));
    expect(mine.slice(0, 2).every(a => a.md5 && !a.phash)).toBe(true);
    expect(mine.slice(2).every(a => !a.md5 && a.phash)).toBe(true);
    expect(inDb(files[0] ?? "")[0]).toMatchObject({ hash: `${"f".repeat(32)}7`, phash: "0000000000000000" });
  });

  it("reads a picture again when its XMP sidecar changed", async () => {
    const a = "/s8/a.jpg";
    fake.disk.set(a, entry(a, 100, 1000));
    const ratings = new Map([[a, 1]]);
    fake.state.readMetadata = async paths => paths.map(p => meta(p, ratings.get(p) ?? 0));
    await addRoot("/s8");
    await settle();
    expect(inDb(a)[0]).toMatchObject({ rating: 1, meta_state: "done" });
    ratings.set(a, 4);
    fake.disk.set(a, entry(a, 100, 1000, 5000));
    emit({ root: "/s8", modified: [entry(a, 100, 1000, 5000)] });
    await settle();
    fake.state.readMetadata = null;
    expect(inDb(a)[0]).toMatchObject({ rating: 4, meta_state: "done", modified_at: 1000, sidecar_modified_at: 5000 });
  });

  it("watches and walks a root again after the watcher lost events", async () => {
    await addRoot("/s9");
    await settle();
    const a = "/s9/a.jpg";
    fake.disk.set(a, entry(a));
    fake.state.watched = [];
    emit({ root: "/s9", rescan: true });
    await settle();
    expect(fake.state.watched).toEqual(["/s9"]);
    expect(inDb(a)).toHaveLength(1);
  });

  it("keeps one row when a file is renamed in case only, as an event batch", async () => {
    const lower = "/ck/a.jpg";
    const upper = "/ck/A.jpg";
    const other = "/ck/b.jpg";
    fake.disk.set(lower, entry(lower));
    await addRoot("/ck");
    await settle();
    await setLocalAssetEdits(db, lower, { rating: 4 }, { appOnly: true });
    fake.disk.delete(lower);
    fake.disk.set(upper, entry(upper));
    fake.disk.set(other, entry(other));
    emit({ root: "/ck", renamed: [{ from: lower, to: upper, dir: false }], created: [entry(other)] });
    await settle();
    expect(rows("SELECT uri, rating FROM local_asset WHERE uri LIKE '/ck/%' ORDER BY uri")).toEqual([
      { uri: upper, rating: 4 },
      { uri: other, rating: null },
    ]);
  });

  it("keeps one row when a file was renamed in case only while the app was closed", async () => {
    const lower = "/cj/a.jpg";
    const upper = "/cj/A.jpg";
    fake.disk.set(lower, entry(lower));
    await addRoot("/cj");
    await settle();
    await setLocalAssetEdits(db, lower, { rating: 3 }, { appOnly: true });
    fake.disk.delete(lower);
    fake.disk.set(upper, entry(upper));
    emit({ root: "/cj", rescan: true });
    await settle();
    expect(rows("SELECT uri, rating FROM local_asset WHERE uri LIKE '/cj/%' ORDER BY uri")).toEqual([{ uri: upper, rating: 3 }]);
  });

  it("backs off when a root keeps losing its watcher", () => {
    expect(lossBackoff("r", 0)).toBe(0);
    expect(lossBackoff("r", 1)).toBe(30_000);
    expect(lossBackoff("r", 2)).toBe(60_000);
    expect(lossBackoff("r", 3)).toBe(120_000);
    for (let i = 0; i < 10; i++) lossBackoff("r", 4);
    expect(lossBackoff("r", 5)).toBe(15 * 60_000);
    expect(lossBackoff("r", 10 * 3600_000)).toBe(0);
  });

  it("keeps one row per file when a folder is renamed in case only", async () => {
    const old = "/cf/Trip/a.jpg";
    const renamed = "/cf/trip/a.jpg";
    fake.disk.set(old, entry(old));
    await addRoot("/cf");
    await settle();
    await setLocalAssetEdits(db, old, { rating: 2 }, { appOnly: true });
    fake.disk.delete(old);
    fake.disk.set(renamed, entry(renamed));
    emit({ root: "/cf", rescan: true });
    await settle();
    expect(rows("SELECT uri, rating FROM local_asset WHERE uri LIKE '/cf/%' ORDER BY uri")).toEqual([{ uri: renamed, rating: 2 }]);
  });

  it("walks again on Windows only the folders that changed, and skips a cycle while a walk runs", async () => {
    const [a, b, c] = ["/sw/d1/a.jpg", "/sw/d2/b.jpg", "/sw/d2/c.jpg"];
    fake.disk.set(a, entry(a));
    fake.disk.set(b, entry(b));
    await addRoot("/sw");
    await settle();
    const root = await rootOf("/sw");
    if (!root) throw new Error("no root");
    fake.disk.set(c, entry(c));
    fake.disk.delete(b);
    fake.state.dirMtime.set("/sw/d2", 2);
    fake.state.sent = [];
    expect(await safetyWalk(root)).toBe("changed folders");
    await settle();
    expect(fake.state.sent).toEqual([c]);
    expect(rows("SELECT uri FROM local_asset WHERE uri LIKE '/sw/%' ORDER BY uri")).toEqual([{ uri: a }, { uri: c }]);
    fake.state.sent = [];
    expect(await safetyWalk(root)).toBe("changed folders");
    expect(fake.state.sent).toEqual([]);
    const listed = gate();
    const release = gate();
    fake.state.walk = async () => {
      listed.open();
      await release.wait;
      return 0;
    };
    const running = safetyWalk(root);
    await listed.wait;
    expect(await safetyWalk(root)).toBe("skipped");
    release.open();
    await running;
    fake.state.walk = null;
    await settle();
    expect(rows("SELECT uri FROM local_asset WHERE uri LIKE '/sw/%' ORDER BY uri")).toEqual([{ uri: a }, { uri: c }]);
    fake.disk.delete(c);
    fake.state.dirMtime.delete("/sw/d2");
    await safetyWalk(root);
    await settle();
    expect(rows("SELECT uri FROM local_asset WHERE uri LIKE '/sw/%' ORDER BY uri")).toEqual([{ uri: a }]);
  });

  it("removes at the end of a walk a row written after the walk read the known rows", async () => {
    const root = "/rw";
    await addRoot(root);
    await settle();
    const x = "/rw/x.jpg";
    const started = gate();
    const release = gate();
    fake.state.walk = async (r, onBatch) => {
      started.open();
      await release.wait;
      const files = [...fake.disk.values()].filter(e => e.path.startsWith(`${r}/`));
      if (files.length > 0) await onBatch(files);
      return files.length;
    };
    emit({ root, rescan: true });
    await started.wait;
    fake.disk.set(x, entry(x));
    emit({ root, created: [entry(x)] });
    await settle();
    expect(inDb(x)).toHaveLength(1);
    fake.disk.delete(x);
    release.open();
    await settle();
    fake.state.walk = null;
    expect(inDb(x)).toHaveLength(0);
  });

  it("stops naming places and says so when the lookup fails, and names them once it works again", async () => {
    const a = "/pl/a.jpg";
    fake.disk.set(a, entry(a));
    fake.state.readMetadata = async paths => paths.map(p => ({ ...meta(p, 0), lat: 46.0207, lon: 7.7591 }));
    fake.state.lookup = () => Promise.reject(new Error("no place names"));
    const seen: { places: number; placesFailed: boolean }[] = [];
    const stop = onLibraryProgress(p => seen.push({ places: p.places, placesFailed: p.placesFailed }));
    const until = async (done: () => boolean) => {
      for (let i = 0; i < 100 && !done(); i++) await new Promise(r => setTimeout(r, 30));
    };
    try {
      await addRoot("/pl");
      await until(() => seen.at(-1)?.placesFailed === true);
      expect(seen.at(-1)).toEqual({ places: 0, placesFailed: true });
      expect(inDb(a)[0]?.place_town ?? null).toBeNull();
      fake.state.lookup = async points =>
        points.map(() => ({ town: "Zermatt", subregion: "Visp District", region: "Valais", country: "Switzerland", countryCode: "CH" }));
      placesChanged();
      await until(() => inDb(a)[0]?.place_town === "Zermatt" && seen.at(-1)?.placesFailed === false);
      expect(inDb(a)[0]).toMatchObject({ place_town: "Zermatt", place_country: "Switzerland" });
      expect(seen.at(-1)?.placesFailed).toBe(false);
      await renameForNewPlaceData();
      expect(await renameForNewPlaceData()).toBe(false);
      fake.state.placesVersion = "GeoNames 2";
      expect(await renameForNewPlaceData()).toBe(true);
      expect(inDb(a)[0]).toMatchObject({ place_town: "Zermatt" });
      expect(Number(inDb(a)[0]?.geocoded_lat)).toBeCloseTo(1046.0207, 9);
      expect(await renameForNewPlaceData()).toBe(false);
      placesChanged();
      await until(() => inDb(a)[0]?.geocoded_lat === 46.0207);
      expect(inDb(a)[0]).toMatchObject({ place_town: "Zermatt", geocoded_lat: 46.0207 });
    } finally {
      stop();
      fake.state.readMetadata = null;
      fake.state.lookup = null;
    }
  });

  it("embeds library files once smart search is ready, keeps going after a failure is retried, and skips a file that changed meanwhile", async () => {
    const a = "/sm/a.jpg";
    const b = "/sm/b.jpg";
    fake.disk.set(a, entry(a));
    fake.disk.set(b, entry(b));
    const embedded = () => rows("SELECT t.thing AS thing FROM local_asset_thing t JOIN local_asset la ON la.id = t.asset_id WHERE la.uri LIKE '/sm/%' ORDER BY la.uri");
    const until = async (done: () => boolean) => {
      for (let i = 0; i < 100 && !done(); i++) await new Promise(r => setTimeout(r, 30));
    };
    const vector = btoa(String.fromCharCode(...new Uint8Array(1024)));
    try {
      await addRoot("/sm");
      await settle();
      expect(embedded()).toHaveLength(0);
      smart.smartFeature.setEnabled(true);
      smart.smartFeature.setPack({ id: "smart-search", state: "ready", done: 1, total: 1, error: null, needsRestart: false });
      await until(() => smart.smartFeature.state().failed !== null);
      expect(smart.smartFeature.state().failed).toContain("no runtime");
      expect(embedded()).toHaveLength(0);
      let first = true;
      fake.state.embed = async items => {
        if (first) {
          first = false;
          fake.disk.set(b, entry(b, 200, 2000));
          emit({ root: "/sm", modified: [entry(b, 200, 2000)] });
          await settle();
        }
        return { onBattery: false, results: items.map(i => ({ id: i.id, outcome: "done", embedding: vector, things: ["beach"] })) };
      };
      smart.smartFeature.setFailed(null);
      await until(() => embedded().length === 2);
      expect(embedded()).toEqual([{ thing: "beach" }, { thing: "beach" }]);
      expect(rows("SELECT COUNT(*) AS n FROM local_asset_embedding e JOIN local_asset la ON la.id = e.asset_id WHERE la.uri = ? AND e.size_bytes = 200", b)).toEqual([{ n: 1 }]);
    } finally {
      fake.state.embed = null;
      smart.smartFeature.setEnabled(false);
      smart.smartFeature.setPack(null);
    }
  });

  it("does not take a batch that turning off stopped for a failure", async () => {
    const a = "/so/a.jpg";
    fake.disk.set(a, entry(a));
    const asked = gate();
    const stopped = gate();
    try {
      await addRoot("/so");
      await settle();
      fake.state.embed = async () => {
        asked.open();
        await stopped.wait;
        throw new Error("Smart search was turned off");
      };
      smart.smartFeature.setEnabled(true);
      smart.smartFeature.setPack({ id: "smart-search", state: "ready", done: 1, total: 1, error: null, needsRestart: false });
      await asked.wait;
      smart.smartFeature.setEnabled(false);
      stopped.open();
      await settle();
      expect(smart.smartFeature.state().failed).toBeNull();
    } finally {
      fake.state.embed = null;
      smart.smartFeature.setEnabled(false);
      smart.smartFeature.setPack(null);
    }
  });

  it("looks again at the unread files of the walked folder only", async () => {
    const c = "/sp/c.jpg";
    const d = "/sq/d.jpg";
    fake.disk.set(c, entry(c));
    fake.disk.set(d, entry(d));
    const unread = () => rows("SELECT la.uri AS uri FROM local_asset_smart s JOIN local_asset la ON la.id = s.asset_id WHERE s.state = 'retry' AND (la.uri LIKE '/sp/%' OR la.uri LIKE '/sq/%') ORDER BY la.uri");
    const asked: string[] = [];
    const until = async (done: () => boolean) => {
      for (let i = 0; i < 100 && !done(); i++) await new Promise(r => setTimeout(r, 30));
    };
    try {
      const root = await addRoot("/sp");
      await addRoot("/sq");
      await settle();
      fake.state.embed = async items => {
        asked.push(...items.map(i => i.path));
        return { onBattery: false, results: items.map(i => ({ id: i.id, outcome: "retry", embedding: null, things: [] })) };
      };
      smart.smartFeature.setEnabled(true);
      smart.smartFeature.setPack({ id: "smart-search", state: "ready", done: 1, total: 1, error: null, needsRestart: false });
      await until(() => unread().length === 2);
      expect(unread()).toEqual([{ uri: c }, { uri: d }]);
      asked.length = 0;
      await safetyWalk(root);
      await until(() => asked.length > 0 && unread().length === 2);
      expect(asked).toEqual([c]);
      expect(unread()).toEqual([{ uri: c }, { uri: d }]);
    } finally {
      fake.state.embed = null;
      smart.smartFeature.setEnabled(false);
      smart.smartFeature.setPack(null);
    }
  });

  it("drops what an embed answers after smart search was turned off, and looks again at an unreadable file after the next walk", async () => {
    const a = "/sn/a.jpg";
    fake.disk.set(a, entry(a));
    const states = () => rows("SELECT s.state AS state FROM local_asset_smart s JOIN local_asset la ON la.id = s.asset_id WHERE la.uri = ?", a);
    const until = async (done: () => boolean) => {
      for (let i = 0; i < 100 && !done(); i++) await new Promise(r => setTimeout(r, 30));
    };
    const ready = () => smart.smartFeature.setPack({ id: "smart-search", state: "ready", done: 1, total: 1, error: null, needsRestart: false });
    try {
      const root = await addRoot("/sn");
      await settle();
      const asked = gate();
      const answer = gate();
      fake.state.embed = async items => {
        asked.open();
        await answer.wait;
        return { onBattery: false, results: items.map(i => ({ id: i.id, outcome: "retry", embedding: null, things: [] })) };
      };
      smart.smartFeature.setEnabled(true);
      ready();
      await asked.wait;
      smart.smartFeature.setEnabled(false);
      answer.open();
      await settle();
      expect(states()).toEqual([{ state: "pending" }]);
      smart.smartFeature.setEnabled(true);
      await until(() => states()[0]?.state === "retry");
      expect(states()).toEqual([{ state: "retry" }]);
      fake.state.embed = async items => ({ onBattery: false, results: items.map(i => ({ id: i.id, outcome: "failed", embedding: null, things: [] })) });
      await safetyWalk(root);
      await until(() => states()[0]?.state === "failed");
      expect(states()).toEqual([{ state: "failed" }]);
    } finally {
      fake.state.embed = null;
      smart.smartFeature.setEnabled(false);
      smart.smartFeature.setPack(null);
    }
  });

  const textReady = () => smart.textFeature.setPack({ id: "text-in-pictures", state: "ready", done: 1, total: 1, error: null, needsRestart: false });
  const textOff = () => {
    fake.state.read = null;
    smart.textFeature.setEnabled(false);
    smart.textFeature.setPack(null);
  };
  const receipt = {
    text: "BAECKEREI SONNENTOR TOTAL 12,50 €",
    blocks: [{ text: "BAECKEREI SONNENTOR TOTAL 12,50 €", box: [[0, 0], [1, 0], [1, 1], [0, 1]] }],
    textArea: 0.1,
  };
  const until = (done: () => boolean) => vi.waitFor(() => expect(done()).toBe(true), { timeout: 3000, interval: 30 });

  it("reads the text in pictures once it is turned on, leaves videos out and finds the documents", async () => {
    const picture = "/tx/a.jpg";
    fake.disk.set(picture, entry(picture));
    fake.disk.set("/tx/v.mp4", { ...entry("/tx/v.mp4"), kind: "video" });
    const asked: string[] = [];
    const documents = () => rows("SELECT la.uri AS uri FROM local_document d JOIN local_asset la ON la.id = d.asset_id WHERE la.uri LIKE '/tx/%'");
    try {
      await addRoot("/tx");
      await settle();
      fake.state.read = async items => {
        asked.push(...items.map(i => i.path).filter(p => p.startsWith("/tx/")));
        return { onBattery: false, results: items.map(i => ({ id: i.id, outcome: "done", found: receipt })) };
      };
      smart.textFeature.setEnabled(true);
      textReady();
      await until(() => documents().length === 1);
      expect(asked).toEqual([picture]);
      expect(documents()).toEqual([{ uri: picture }]);
      fake.disk.set(picture, entry(picture, 200, 2000));
      fake.state.read = async items => ({ onBattery: false, results: items.map(i => ({ id: i.id, outcome: "done", found: { text: "", blocks: [], textArea: 0 } })) });
      emit({ root: "/tx", modified: [entry(picture, 200, 2000)] });
      await settle();
      smart.textFeature.setPack(null);
      textReady();
      await until(() => documents().length === 0);
    } finally {
      textOff();
    }
  });

  it("drops what was read after text in pictures was turned off, and reads an unreadable file again after the next walk of its folder", async () => {
    const a = "/ty/a.jpg";
    fake.disk.set(a, entry(a));
    fake.disk.set("/tz/b.jpg", entry("/tz/b.jpg"));
    const states = () => rows("SELECT s.text_state AS state FROM local_asset_smart s JOIN local_asset la ON la.id = s.asset_id WHERE la.uri LIKE '/ty/%' OR la.uri LIKE '/tz/%' ORDER BY la.uri").map(r => r.state);
    const answer = (outcome: string) => async (items: { id: string }[]) => ({ onBattery: false, results: items.map(i => ({ id: i.id, outcome, found: null })) });
    try {
      const root = await addRoot("/ty");
      await addRoot("/tz");
      await settle();
      const asked = gate();
      const stopped = gate();
      fake.state.read = async () => {
        asked.open();
        await stopped.wait;
        throw new Error("Text in pictures was turned off");
      };
      smart.textFeature.setEnabled(true);
      textReady();
      await asked.wait;
      smart.textFeature.setEnabled(false);
      stopped.open();
      await settle();
      expect(smart.textFeature.state().failed).toBeNull();
      expect(states()).toEqual(["pending", "pending"]);
      fake.state.read = answer("retry");
      smart.textFeature.setEnabled(true);
      await until(() => states().every(s => s === "retry"));
      fake.state.read = answer("failed");
      await safetyWalk(root);
      await until(() => states()[0] === "failed");
      expect(states()).toEqual(["failed", "retry"]);
    } finally {
      textOff();
    }
  });
});

describe("a pass that has not asked the model yet", { timeout: 30_000 }, () => {
  it.each([
    { pack: "smart-search", feature: smart.smartFeature, ask: "embed" },
    { pack: "text-in-pictures", feature: smart.textFeature, ask: "read" },
  ] as const)("does not ask it, nor report an error, once $pack is turned off", async ({ pack, feature, ask }) => {
    const root = `/race-${ask}`;
    const picture = `${root}/a.jpg`;
    fake.disk.set(picture, entry(picture));
    await addRoot(root);
    await settle();
    const refuse = vi.fn(() => Promise.reject(new Error("not ready yet")));
    fake.state[ask] = refuse;
    try {
      feature.setPack({ id: pack, state: "ready", done: 1, total: 1, error: null, needsRestart: false });
      feature.setEnabled(true);
      await Promise.resolve();
      await Promise.resolve();
      feature.setEnabled(false);
      await settle();
      expect(refuse).not.toHaveBeenCalled();
      expect(feature.state().failed).toBeNull();
      feature.setEnabled(true);
      await vi.waitFor(() => expect(feature.state().failed).toContain("not ready yet"));
    } finally {
      fake.state[ask] = null;
      feature.setEnabled(false);
      feature.setPack(null);
    }
  });
});

describe("afterQuiet", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("runs once the changes stop, and at the latest after the longest wait", () => {
    let clock = 0;
    const run = vi.fn();
    const nudge = afterQuiet(run, 3000, 10_000, () => clock);
    for (let i = 0; i < 5; i++) {
      nudge();
      clock += 1000;
      vi.advanceTimersByTime(1000);
    }
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3000);
    expect(run).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 12; i++) {
      nudge();
      clock += 1000;
      vi.advanceTimersByTime(1000);
    }
    expect(run).toHaveBeenCalledTimes(2);
  });
});
