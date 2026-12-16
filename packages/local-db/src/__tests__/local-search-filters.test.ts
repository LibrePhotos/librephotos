import { sql } from "drizzle-orm";
import { addFolderRoot, applyFileMetadata, upsertWalkedFiles, type FileMetadata, type WalkedFile } from "../queries/library";
import {
  hasLocalSearchFilter,
  localCameraValues,
  localSearchSuggestions,
  matchesWords,
  suggestionWords,
  searchLocalAssets,
  searchLocalAssetsSql,
} from "../queries/local-search";
import { createTestDb, type TestDb } from "../testing";

const SEP = String.fromCharCode(92);
const ROOT = "C:\\Users\\me\\Pictures";
const root = { id: "root-1", path: ROOT };

function file(folder: string, name: string, over: Partial<WalkedFile> = {}): WalkedFile {
  const dir = `${ROOT}\\${folder}`;
  return { path: `${dir}\\${name}`, folder: dir, name, size: 1000, mtimeMs: Date.UTC(2023, 0, 1), kind: "image", ...over };
}

function meta(f: WalkedFile, day: string, over: Partial<FileMetadata> = {}): FileMetadata {
  return {
    path: f.path,
    format: "JPEG",
    width: 4000,
    height: 3000,
    takenAt: `${day}T12:00:00`,
    takenMs: Date.parse(`${day}T12:00:00Z`),
    camera: "Canon EOS R5",
    cameraMake: "Canon",
    cameraModel: "Canon EOS R5",
    lens: null,
    lat: null,
    lon: null,
    ...over,
  };
}

const beach = file("Summer 2019", "beach.jpg");
const dunes = file("Summer 2019", "dunes.jpg");
const clip = file("Summer 2019", "waves.mp4", { kind: "video" });
const raw = file("Summer 2019", "IMG_1.CR3", { kind: "raw" });
const snow = file("Winter 2020", "snow beach.jpg");
const notes = file("Summer 2019", "notes.jpg");
const dayOne = file(`Trip${SEP}Day 1`, "a.jpg");
const dayTen = file(`Trip${SEP}Day 10`, "IMG_1234.jpg");
const noCamera = { camera: null, cameraMake: null, cameraModel: null };

describe("local search filters, order and suggestions", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...root, title: "Pictures", backup: false });
    await upsertWalkedFiles(t.db, root, [beach, dunes, clip, raw, snow, notes, dayOne, dayTen]);
    await applyFileMetadata(t.db, [
      meta(beach, "2019-08-01", { rating: 5, keywords: ["Holiday", "sea"] }),
      meta(dunes, "2019-08-03", { rating: 2, keywords: ["holiday"] }),
      meta(clip, "2019-08-02", { camera: "Apple iPhone 15", cameraMake: "Apple", cameraModel: "iPhone 15", format: "MP4" }),
      meta(raw, "2019-07-30", { format: "CR3", rating: 4 }),
      meta(snow, "2020-01-10", { camera: "FUJIFILM X-T5", cameraMake: "FUJIFILM", cameraModel: "X-T5", keywords: ["snow"] }),
      meta(notes, "2019-01-01", { takenAt: null, takenMs: null, ...noCamera }),
      meta(dayOne, "2021-05-01", noCamera),
      meta(dayTen, "2021-05-02", noCamera),
    ]);
  });
  afterEach(() => t.close());

  const names = async (q: string, opts: Parameters<typeof searchLocalAssets>[2] = {}) =>
    (await searchLocalAssets(t.db, q, opts)).map((r) => r.name);

  it("says when a filter is set", () => {
    expect(hasLocalSearchFilter(undefined)).toBe(false);
    expect(hasLocalSearchFilter({})).toBe(false);
    expect(hasLocalSearchFilter({ camera: "x" })).toBe(true);
    expect(hasLocalSearchFilter({ rating: "favorites" })).toBe(true);
    expect(hasLocalSearchFilter({ folder: "Pictures/Trip" })).toBe(true);
  });

  it("narrows words by rating, favourites, file type, camera and days", async () => {
    expect(await names("summer")).toEqual(["notes.jpg", "dunes.jpg", "waves.mp4", "beach.jpg", "IMG_1.CR3"]);
    expect(await names("summer", { filter: { rating: 3 } })).toEqual(["beach.jpg", "IMG_1.CR3"]);
    expect(await names("summer", { filter: { rating: "favorites" } })).toEqual(["beach.jpg", "IMG_1.CR3"]);
    expect(await names("summer", { filter: { fileType: "video" } })).toEqual(["waves.mp4"]);
    expect(await names("summer", { filter: { fileType: "raw" } })).toEqual(["IMG_1.CR3"]);
    expect(await names("summer", { filter: { fileType: "image" } })).toEqual(["notes.jpg", "dunes.jpg", "beach.jpg"]);
    expect(await names("summer", { filter: { camera: "iphone 15" } })).toEqual(["waves.mp4"]);
    expect(await names("summer", { filter: { camera: "Apple iPhone 15" } })).toEqual([]);
    expect(await names("summer", { filter: { takenAfter: "2019-08-01", takenBefore: "2019-08-02" } })).toEqual([
      "waves.mp4",
      "beach.jpg",
    ]);
    expect(await names("summer", { filter: { takenAfter: "2019-08-02" } })).toEqual(["dunes.jpg", "waves.mp4"]);
    expect(await names("summer", { filter: { takenBefore: "2019-07-31" } })).toEqual(["IMG_1.CR3"]);
  });

  it("filters cameras by model, like the server's camera filter", async () => {
    expect(await names("", { filter: { camera: "x-t5" } })).toEqual(["snow beach.jpg"]);
    expect(await names("", { filter: { camera: "FUJIFILM X-T5" } })).toEqual([]);
  });

  it("leaves pictures without a date out of a taken filter", async () => {
    expect(await names("", { filter: { takenAfter: "2019-08-02" } })).not.toContain("notes.jpg");
    expect(await names("", { filter: { takenBefore: "2030-01-01" } })).not.toContain("notes.jpg");
    expect(await names("notes")).toEqual(["notes.jpg"]);
  });

  it("filters by one exact folder, not by its words", async () => {
    expect(await names("", { filter: { folder: "Pictures/Trip/Day 1" } })).toEqual(["a.jpg"]);
    expect(await names("", { filter: { folder: "Pictures/Summer 2019" }, order: "oldest" })).toEqual([
      "IMG_1.CR3",
      "beach.jpg",
      "waves.mp4",
      "dunes.jpg",
      "notes.jpg",
    ]);
  });

  it("lists by filters alone, newest or oldest first, and nothing without words or filters", async () => {
    expect(await names("")).toEqual([]);
    expect(await names("", { filter: { camera: "Canon EOS R5" } })).toEqual(["dunes.jpg", "beach.jpg", "IMG_1.CR3"]);
    expect(await names("", { filter: { camera: "Canon EOS R5" }, order: "oldest" })).toEqual([
      "IMG_1.CR3",
      "beach.jpg",
      "dunes.jpg",
    ]);
  });

  it("sorts by date either way, or by relevance", async () => {
    expect(await names("beach", { order: "oldest" })).toEqual(["beach.jpg", "snow beach.jpg"]);
    expect(await names("beach", { order: "newest" })).toEqual(["snow beach.jpg", "beach.jpg"]);
    expect((await names("beach", { order: "relevance" })).sort()).toEqual(["beach.jpg", "snow beach.jpg"]);
    expect(await names("holiday sea", { order: "relevance" })).toEqual(["beach.jpg"]);
  });

  it("drives a filter-only list by the timeline index and a worded one by the full-text index", async () => {
    const plan = async (q: string, opts: Parameters<typeof searchLocalAssetsSql>[1]) => {
      const statement = searchLocalAssetsSql(q, opts);
      if (!statement) throw new Error("no statement");
      const rows = await t.db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${statement}`);
      return rows.map((r) => r.detail).join(" | ");
    };
    expect(await plan("", { filter: { rating: 3 } })).toMatch(/idx_local_asset_timeline/);
    expect(await plan("", { filter: { takenAfter: "2019-01-01" }, order: "oldest" })).toMatch(/idx_local_asset_timeline/);
    expect(await plan("beach", { filter: { camera: "x" } })).toMatch(/VIRTUAL TABLE INDEX/);
    expect(searchLocalAssetsSql("", {})).toBeNull();
  });

  it("suggests folders, file names, keywords and cameras that match every word", async () => {
    const s = await localSearchSuggestions(t.db, "summ");
    expect(s.folders).toEqual([{ value: "Pictures/Summer 2019", count: 5 }]);
    expect(s.files).toEqual([]);
    const h = await localSearchSuggestions(t.db, "holi");
    expect(h.keywords).toEqual([{ value: "holiday", count: 2 }]);
    const b = await localSearchSuggestions(t.db, "beach");
    expect(b.files.map((r) => r.name)).toEqual(["snow beach.jpg", "beach.jpg"]);
    const f = await localSearchSuggestions(t.db, "fuji");
    expect(f.cameras).toEqual([{ value: "X-T5", count: 1 }]);
    const a = await localSearchSuggestions(t.db, "iphone");
    expect(a.cameras).toEqual([{ value: "iPhone 15", count: 1 }]);
    expect(await localSearchSuggestions(t.db, "  ")).toEqual({ folders: [], files: [], keywords: [], cameras: [], places: [], things: [] });
  });

  it("matches words at word starts only", () => {
    expect(matchesWords("Summer 2019", ["sum"])).toBe(true);
    expect(matchesWords("Summer 2019", ["umm"])).toBe(false);
    expect(matchesWords("Summer 2019", ["sum", "20"])).toBe(true);
    expect(matchesWords("Summer", [])).toBe(false);
    expect(matchesWords("Café Zürich", ["cafe", "zur"])).toBe(true);
    expect(matchesWords("Cafe", ["café"])).toBe(true);
    const nfd = "Zürich".normalize("NFD");
    expect(matchesWords(nfd, ["zurich"])).toBe(true);
    expect(matchesWords("Zürich", suggestionWords(nfd))).toBe(true);
    expect(suggestionWords(nfd)).toEqual(["zurich"]);
  });

  it("keeps folders that differ only in case apart, as the folder filter does", async () => {
    const lower = file(`trip${SEP}Day 1`, "b.jpg");
    await upsertWalkedFiles(t.db, root, [lower]);
    await applyFileMetadata(t.db, [meta(lower, "2021-05-03", noCamera)]);
    const s = await localSearchSuggestions(t.db, "day 1", { each: 5 });
    expect(s.folders).toEqual(
      expect.arrayContaining([
        { value: "Pictures/Trip/Day 1", count: 1 },
        { value: "Pictures/trip/Day 1", count: 1 },
      ])
    );
    expect(await names("", { filter: { folder: "Pictures/trip/Day 1" } })).toEqual(["b.jpg"]);
  });

  it("lists the library's camera models, most pictures first", async () => {
    expect(await localCameraValues(t.db)).toEqual([
      { value: "Canon EOS R5", count: 3 },
      { value: "iPhone 15", count: 1 },
      { value: "X-T5", count: 1 },
    ]);
  });
});
