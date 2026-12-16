import {
  addFolderRoot,
  applyFileMetadata,
  localAssetByUri,
  pendingMetadata,
  requestVideoDetails,
  retryMetadata,
  upsertLooseFile,
  upsertWalkedFiles,
  type FileMetadata,
  type WalkedFile,
} from "../queries/library";
import { setLocalHidden, trashLocalAssets } from "../queries/local-flags";
import { revertLocalPhotoEdits, saveLocalPhotoEdit } from "../queries/local-photo-edits";
import { localSearchSuggestions, searchLocalAssets } from "../queries/local-search";
import {
  adoptSmartVersion,
  applyEmbeddings,
  clearEmbeddings,
  countPendingEmbeddings,
  localAssetThings,
  localThings,
  pendingEmbeddings,
  retryEmbeddings,
  smartCandidates,
  type EmbeddingResult,
  type PendingEmbedding,
} from "../queries/smart";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "C:\\Pictures";
const root = { id: "root-1", path: ROOT };
const MODEL = "openclip_vitb32";
const V1 = { model: MODEL, thingsVersion: "t1" };

function file(name: string, day: number): WalkedFile {
  return { path: `${ROOT}\\${name}`, folder: ROOT, name, size: 1000, mtimeMs: Date.UTC(2023, 0, day), kind: "image" };
}

function meta(f: WalkedFile, day: string): FileMetadata {
  return {
    path: f.path,
    format: "JPEG",
    width: 4000,
    height: 3000,
    takenAt: `${day}T12:00:00`,
    takenMs: Date.parse(`${day}T12:00:00Z`),
    camera: null,
    cameraMake: null,
    cameraModel: null,
    lens: null,
    lat: null,
    lon: null,
  };
}

const beach = file("beach.jpg", 1);
const dog = file("dog.jpg", 2);
const desk = file("desk.jpg", 3);

const THINGS: Record<string, string[]> = { "beach.jpg": ["beach", "sea"], "dog.jpg": ["dog", "beach"], "desk.jpg": ["computer"] };

const vector = (n: number) => new Uint8Array(1024).fill(n);

const embed = (rows: readonly PendingEmbedding[]): EmbeddingResult[] =>
  rows.map((r) => ({
    id: r.id,
    sizeBytes: r.size_bytes,
    modifiedAt: r.modified_at,
    outcome: "done",
    embedding: r.embedding === null ? vector(1) : null,
    things: THINGS[r.uri.split("\\").pop() ?? ""] ?? [],
  }));

describe("smart search data of local files", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...root, title: "Pictures", backup: false });
    await upsertWalkedFiles(t.db, root, [beach, dog, desk]);
    await applyFileMetadata(t.db, [meta(beach, "2023-07-01"), meta(dog, "2023-07-02"), meta(desk, "2021-01-01")]);
  });
  afterEach(() => t.close());

  const run = async () => {
    await adoptSmartVersion(t.db, V1);
    for (;;) {
      const rows = await pendingEmbeddings(t.db, MODEL, 2);
      if (rows.length === 0) return;
      await applyEmbeddings(t.db, MODEL, embed(rows));
    }
  };
  const id = async (f: WalkedFile) => (await localAssetByUri(t.db, f.path))?.id ?? "";

  it("keeps what it knows of the original file while the photo is edited, and shows the edited picture", async () => {
    await run();
    const recipe = '{"version":1,"light":{"exposure":1}}';
    const edit = JSON.stringify([recipe, 4000, 3000]);
    const shown = async () => ({
      pending: await countPendingEmbeddings(t.db),
      found: (await smartCandidates(t.db, [await id(dog)])).map((r) => r.edit),
      thing: (await localThings(t.db)).find((x) => x.thing === "dog")?.cover.edit,
    });
    for (const baseVersion of [0, 1]) {
      await saveLocalPhotoEdit(t.db, {
        uri: dog.path,
        file: { sizeBytes: dog.size, modifiedAt: dog.mtimeMs },
        md5: null,
        baseVersion,
        recipe,
        history: "[]",
        historyCursor: -1,
        width: 4000,
        height: 3000,
      });
      expect(await shown()).toEqual({ pending: 0, found: [edit], thing: edit });
    }
    await revertLocalPhotoEdits(t.db, dog.path);
    expect(await shown()).toEqual({ pending: 0, found: [null], thing: null });
  });

  it("embeds every library file once, newest first", async () => {
    expect(await countPendingEmbeddings(t.db)).toBe(3);
    const first = await pendingEmbeddings(t.db, MODEL, 10);
    expect(first.map((r) => r.uri)).toEqual([dog.path, beach.path, desk.path]);
    expect(first.every((r) => r.embedding === null)).toBe(true);
    await run();
    expect(await countPendingEmbeddings(t.db)).toBe(0);
    expect(await localAssetThings(t.db, dog.path)).toEqual(["dog", "beach"]);
  });

  it("never records an embedding for a file that changed while it was embedded", async () => {
    const rows = await pendingEmbeddings(t.db, MODEL, 10);
    await upsertWalkedFiles(t.db, root, [{ ...dog, size: 2000 }]);
    await applyEmbeddings(t.db, MODEL, embed(rows));
    expect(await countPendingEmbeddings(t.db)).toBe(1);
    expect(await localAssetThings(t.db, dog.path)).toEqual([]);
    await run();
    expect(await countPendingEmbeddings(t.db)).toBe(0);
  });

  it("an edited file is embedded again and its old things are not shown meanwhile", async () => {
    await run();
    await upsertWalkedFiles(t.db, root, [{ ...beach, mtimeMs: Date.UTC(2024, 0, 1) }]);
    expect(await countPendingEmbeddings(t.db)).toBe(1);
    expect(await localAssetThings(t.db, beach.path)).toEqual([]);
  });

  it("reading the details of an unchanged video again keeps its embedding and things", async () => {
    const clip: WalkedFile = { ...file("clip.mp4", 4), kind: "video" };
    THINGS["clip.mp4"] = ["lake"];
    await upsertWalkedFiles(t.db, root, [clip]);
    await applyFileMetadata(t.db, [meta(clip, "2023-07-03")]);
    await run();
    const embedding = () => t.sqlite.prepare("SELECT * FROM local_asset_embedding WHERE asset_id = (SELECT id FROM local_asset WHERE uri = ?)").get(clip.path);
    const before = embedding();
    const rereadAs = async (next: FileMetadata | null) => {
      expect((await pendingMetadata(t.db, 10)).map((r) => r.uri)).toEqual([clip.path]);
      await applyFileMetadata(t.db, next === null ? [] : [next], [], undefined, next === null ? [clip.path] : []);
      expect(await countPendingEmbeddings(t.db)).toBe(0);
      expect(embedding()).toEqual(before);
      expect(await localAssetThings(t.db, clip.path)).toEqual(["lake"]);
    };
    expect(await requestVideoDetails(t.db)).toBe(1);
    await rereadAs(null);
    await retryMetadata(t.db);
    await rereadAs({ ...meta(clip, "2022-05-05"), cameraMake: "Apple", cameraModel: "iPhone 15" });
  });

  it("a new tag list only recomputes things and hands back the stored embedding", async () => {
    await run();
    await adoptSmartVersion(t.db, V1);
    expect(await countPendingEmbeddings(t.db)).toBe(0);
    await adoptSmartVersion(t.db, { ...V1, thingsVersion: "t2" });
    const rows = await pendingEmbeddings(t.db, MODEL, 10);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.embedding?.length === 1024)).toBe(true);
    await applyEmbeddings(t.db, MODEL, embed(rows).map((r) => ({ ...r, things: ["lake"] })));
    expect(await localAssetThings(t.db, desk.path)).toEqual(["lake"]);
    await adoptSmartVersion(t.db, { model: "other", thingsVersion: "t2" });
    const again = await pendingEmbeddings(t.db, "other", 10);
    expect(again).toHaveLength(3);
    expect(again.every((r) => r.embedding === null)).toBe(true);
  });

  it("finds files by their things and filters by a thing", async () => {
    await run();
    const names = async (q: string, thing?: string) =>
      (await searchLocalAssets(t.db, q, { things: true, filter: thing === undefined ? undefined : { thing } })).map((r) => r.name).sort();
    expect(await names("beach")).toEqual(["beach.jpg", "dog.jpg"]);
    expect(await names("computer")).toEqual(["desk.jpg"]);
    expect(await names("", "dog")).toEqual(["dog.jpg"]);
    expect(await names("", "do")).toEqual([]);
    const suggestions = await localSearchSuggestions(t.db, "bea", { things: true });
    expect(suggestions.things).toEqual([{ value: "beach", count: 2 }]);
  });

  it("matches things only when asked, so kept files stay silent while smart search is off", async () => {
    await run();
    expect(await searchLocalAssets(t.db, "beach")).toHaveLength(1);
    expect((await localSearchSuggestions(t.db, "comp")).things).toEqual([]);
  });

  it("finds a photo by a word of its name and one of its things together, best name match first", async () => {
    await run();
    const names = async (q: string, order: "relevance" | "oldest") =>
      (await searchLocalAssets(t.db, q, { things: true, order })).map((r) => r.name);
    expect(await names("dog beach", "relevance")).toEqual(["dog.jpg"]);
    expect(await names("beach", "relevance")).toEqual(["beach.jpg", "dog.jpg"]);
    expect(await names("beach", "oldest")).toEqual(["beach.jpg", "dog.jpg"]);
    expect(await names("dog nothing", "relevance")).toEqual([]);
  });

  it("looks again at a file it could not read, and never again at one it could not decode", async () => {
    const rows = await pendingEmbeddings(t.db, MODEL, 10);
    const dogId = rows.find((r) => r.uri === dog.path)?.id;
    await applyEmbeddings(t.db, MODEL, embed(rows).map((r) => ({ ...r, outcome: r.id === dogId ? "retry" : "failed", embedding: null, things: [] })));
    expect(await countPendingEmbeddings(t.db)).toBe(0);
    const other = await addFolderRoot(t.db, { id: "other", path: "/Other", title: "Other" });
    expect(await retryEmbeddings(t.db, other)).toBe(0);
    expect(await countPendingEmbeddings(t.db)).toBe(0);
    expect(await retryEmbeddings(t.db, root.id)).toBe(1);
    expect((await pendingEmbeddings(t.db, MODEL, 10)).map((r) => r.uri)).toEqual([dog.path]);
    await upsertWalkedFiles(t.db, root, [{ ...desk, size: 3000 }]);
    expect(await countPendingEmbeddings(t.db)).toBe(2);
  });

  it("follows the library: a file that joins waits for the pass, one that leaves is forgotten", async () => {
    await run();
    const count = (table: string) => t.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
    await upsertLooseFile(t.db, file("loose.jpg", 4));
    expect(await countPendingEmbeddings(t.db)).toBe(0);
    await upsertWalkedFiles(t.db, root, [file("new.jpg", 5)]);
    expect(await countPendingEmbeddings(t.db)).toBe(1);
    t.sqlite.prepare("DELETE FROM local_album_asset WHERE asset_id = ?").run(await id(dog));
    expect(count("local_asset_embedding")).toEqual({ n: 2 });
    expect(count("local_asset_thing")).toEqual({ n: 3 });
    expect((await localThings(t.db)).map((x) => [x.thing, x.count])).toContainEqual(["beach", 1]);
  });

  it("stores nothing for a file whose folder left the library during its batch", async () => {
    const claimed = await pendingEmbeddings(t.db, MODEL, 10);
    expect(claimed).toHaveLength(3);
    t.sqlite.prepare("DELETE FROM local_album_asset WHERE asset_id = ?").run(await id(dog));
    await applyEmbeddings(t.db, MODEL, embed(claimed));
    const count = (table: string) => t.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE asset_id = ?`);
    expect(count("local_asset_embedding").get(await id(dog))).toEqual({ n: 0 });
    expect(count("local_asset_thing").get(await id(dog))).toEqual({ n: 0 });
    expect(count("local_asset_embedding").get(await id(beach))).toEqual({ n: 1 });
  });

  it("lists things by count with the newest photo as cover", async () => {
    await run();
    const things = await localThings(t.db);
    expect(things.map((x) => [x.thing, x.count, x.cover.name])).toEqual([
      ["beach", 2, "dog.jpg"],
      ["computer", 1, "desk.jpg"],
      ["dog", 1, "dog.jpg"],
      ["sea", 1, "beach.jpg"],
    ]);
  });

  it("leaves hidden and trashed photos out of things, candidates and the pass", async () => {
    await run();
    await setLocalHidden(t.db, [await id(dog)], true);
    await trashLocalAssets(t.db, [await id(desk)]);
    expect((await localThings(t.db)).map((x) => [x.thing, x.count])).toEqual([
      ["beach", 1],
      ["sea", 1],
    ]);
    const ids = [await id(desk), await id(dog), await id(beach)];
    expect((await smartCandidates(t.db, ids)).map((r) => r.name)).toEqual(["beach.jpg"]);
    await adoptSmartVersion(t.db, { ...V1, thingsVersion: "t2" });
    expect(await countPendingEmbeddings(t.db)).toBe(1);
    await setLocalHidden(t.db, [await id(dog)], false);
    expect(await countPendingEmbeddings(t.db)).toBe(2);
  });

  it("keeps the semantic order of candidates and applies the search filters", async () => {
    await run();
    const ids = [await id(desk), await id(beach), await id(dog)];
    expect((await smartCandidates(t.db, ids)).map((r) => r.name)).toEqual(["desk.jpg", "beach.jpg", "dog.jpg"]);
    const dated = await smartCandidates(t.db, ids, { filter: { takenAfter: "2023-01-01" } });
    expect(dated.map((r) => r.name)).toEqual(["beach.jpg", "dog.jpg"]);
  });

  it("keeps to the map area for meaning matches, a thing and words that name a thing", async () => {
    await run();
    const place = t.sqlite.prepare("UPDATE local_asset SET latitude = ?, longitude = ? WHERE uri = ?");
    place.run(48.1, 11.5, beach.path);
    place.run(60.2, 24.9, dog.path);
    const area = { south: 47, west: 10, north: 49, east: 13 };
    const names = async (rows: Promise<{ name: string | null }[]>) => (await rows).map((r) => r.name);
    const ids = [await id(desk), await id(dog), await id(beach)];
    expect(await names(smartCandidates(t.db, ids, { filter: { area } }))).toEqual(["beach.jpg"]);
    expect(await names(searchLocalAssets(t.db, "", { filter: { thing: "beach" } }))).toHaveLength(2);
    expect(await names(searchLocalAssets(t.db, "", { filter: { thing: "beach", area } }))).toEqual(["beach.jpg"]);
    expect(await names(searchLocalAssets(t.db, "dog", { things: true, filter: { area } }))).toEqual([]);
    expect(await names(searchLocalAssets(t.db, "beach", { things: true, filter: { area }, order: "relevance" }))).toEqual(["beach.jpg"]);
  });

  it("forgets embeddings and things when a file leaves or the index is cleared", async () => {
    await run();
    const schema = () => t.sqlite.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY type, name").all();
    const before = schema();
    await clearEmbeddings(t.db);
    expect(schema()).toEqual(before);
    expect(await countPendingEmbeddings(t.db)).toBe(3);
    expect(await searchLocalAssets(t.db, "computer", { things: true })).toEqual([]);
    expect(await localThings(t.db)).toEqual([]);
    await run();
    t.sqlite.prepare("DELETE FROM local_asset WHERE uri = ?").run(desk.path);
    expect(t.sqlite.prepare("SELECT COUNT(*) AS n FROM local_asset_embedding").get()).toEqual({ n: 2 });
  });
});
