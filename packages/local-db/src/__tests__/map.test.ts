import { addFolderRoot, applyFileMetadata, localTimelinePage, upsertWalkedFiles, type FileMetadata, type WalkedFile } from "../queries/library";
import { setLocalArchived, setLocalHidden, trashLocalAssets } from "../queries/local-flags";
import { searchLocalAssets } from "../queries/local-search";
import { localMapSpot, mapPointBounds, type LocalMapBounds, type LocalMapPoint } from "../queries/map";
import { applyPlaces, localMapPoints, localPlaces, pendingPlaces, placesInArea, type PlaceNames } from "../queries/places";
import { writeStackLayout, type StackLayout } from "../queries/stacks";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "C:\\Pictures";
const root = { id: "root-1", path: ROOT };

const MUNICH: [number, number] = [48.13743, 11.57549];
const BERLIN: [number, number] = [52.52001, 13.40495];
const FIJI: [number, number] = [-17.71337, 178.06503];
const SAMOA: [number, number] = [-13.75903, -172.10462];
const AROUND_MUNICH: LocalMapBounds = { south: 47.0, west: 10.0, north: 49.0, east: 13.0 };
const PACIFIC: LocalMapBounds = { south: -20, west: 170, north: -10, east: -170 };

function file(name: string): WalkedFile {
  return { path: `${ROOT}\\${name}`, folder: ROOT, name, size: 1000, mtimeMs: Date.UTC(2023, 0, 1), kind: "image" };
}

function meta(f: WalkedFile, day: string, at: [number, number] | null): FileMetadata {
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
    lat: at?.[0] ?? null,
    lon: at?.[1] ?? null,
  };
}

async function library(t: TestDb, photos: [string, string, [number, number] | null][]): Promise<void> {
  await addFolderRoot(t.db, { ...root, title: "Pictures", backup: false });
  const files = photos.map(([name]) => file(name));
  await upsertWalkedFiles(t.db, root, files);
  await applyFileMetadata(
    t.db,
    photos.map(([name, day, at], i) => meta(files[i] ?? file(name), day, at))
  );
}

const names = (rows: { name: string | null }[]) => rows.map((r) => r.name).sort();

describe("map points of local files", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("draws one point per spot that counts its photos", async () => {
    await library(t, [
      ["a.jpg", "2023-07-01", MUNICH],
      ["b.jpg", "2023-07-02", [MUNICH[0] + 0.000001, MUNICH[1]]],
      ["c.jpg", "2023-07-03", BERLIN],
    ]);
    expect(await localMapPoints(t.db)).toEqual({ points: [[...MUNICH, 2], [...BERLIN, 1]], photoCount: 3, places: { names: [], at: [] } });
  });

  it("leaves out photos without a usable position", async () => {
    await library(t, [
      ["a.jpg", "2023-07-01", null],
      ["b.jpg", "2023-07-02", [0, 0]],
    ]);
    expect(await localMapPoints(t.db)).toEqual({ points: [], photoCount: 0, places: { names: [], at: [] } });
  });

  it("leaves out hidden and trashed photos, keeps archived ones", async () => {
    await library(t, [
      ["a.jpg", "2023-07-01", MUNICH],
      ["b.jpg", "2023-07-02", MUNICH],
      ["c.jpg", "2023-07-03", MUNICH],
      ["d.jpg", "2023-07-04", BERLIN],
    ]);
    const id = async (name: string) => (await searchLocalAssets(t.db, name)).find((r) => r.name === name)?.id ?? "";
    const [a, b, c] = [await id("a.jpg"), await id("b.jpg"), await id("c.jpg")];
    await setLocalHidden(t.db, [a], true);
    await trashLocalAssets(t.db, [b]);
    await setLocalArchived(t.db, [c], true);
    const { points } = await localMapPoints(t.db);
    expect(points).toEqual([[...MUNICH, 1], [...BERLIN, 1]]);
    expect((await localMapSpot(t.db, points.slice(0, 1))).map((r) => r.name)).toEqual(["c.jpg"]);
  });

  it("counts only the folder asked for", async () => {
    await library(t, [["a.jpg", "2023-07-01", MUNICH]]);
    expect((await localMapPoints(t.db, { rootId: "root-1" })).photoCount).toBe(1);
    expect((await localMapPoints(t.db, { rootId: "elsewhere" })).photoCount).toBe(0);
  });
});

describe("the map-area filter", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await library(t, [
      ["fiji.jpg", "2023-01-01", FIJI],
      ["samoa.jpg", "2023-01-02", SAMOA],
      ["munich.jpg", "2023-01-03", MUNICH],
      ["munich-old.jpg", "2019-01-03", MUNICH],
      ["berlin.jpg", "2023-01-04", BERLIN],
      ["nowhere.jpg", "2023-01-05", null],
    ]);
  });
  afterEach(() => t.close());

  it("takes the photos inside a view", async () => {
    expect(names(await searchLocalAssets(t.db, "", { filter: { area: AROUND_MUNICH } }))).toEqual(["munich-old.jpg", "munich.jpg"]);
  });

  it("takes a view across the antimeridian", async () => {
    expect(names(await searchLocalAssets(t.db, "", { filter: { area: PACIFIC } }))).toEqual(["fiji.jpg", "samoa.jpg"]);
  });

  it("includes the edges", async () => {
    const edge = { south: MUNICH[0], west: MUNICH[1], north: MUNICH[0], east: MUNICH[1] };
    expect(names(await searchLocalAssets(t.db, "", { filter: { area: edge } }))).toEqual(["munich-old.jpg", "munich.jpg"]);
  });

  it("combines with the other filters and with words", async () => {
    const filter = { area: AROUND_MUNICH, takenAfter: "2022-01-01" };
    expect(names(await searchLocalAssets(t.db, "", { filter }))).toEqual(["munich.jpg"]);
    expect(names(await searchLocalAssets(t.db, "old", { filter: { area: AROUND_MUNICH } }))).toEqual(["munich-old.jpg"]);
  });

  it("names only the places with a photo inside the view", async () => {
    const GERMANY = (town: string): PlaceNames => ({ town, subregion: "", region: "Bavaria", country: "Germany" });
    const pending = await pendingPlaces(t.db, 100);
    await applyPlaces(
      t.db,
      pending.map((p) => ({ ...p, place: p.latitude === null ? null : p.latitude > 50 ? GERMANY("Berlin") : p.latitude > 40 ? GERMANY("Munich") : null }))
    );
    const all = await localPlaces(t.db);
    expect(all.map((c) => [c.country, c.count])).toEqual([["Germany", 3]]);
    const inView = await localPlaces(t.db, {}, AROUND_MUNICH);
    expect(inView.map((c) => [c.country, c.count, c.towns.map((x) => x.town)])).toEqual([["Germany", 2, ["Munich"]]]);
    expect(await localPlaces(t.db, {}, PACIFIC)).toEqual([]);
  });

  it("counts the places in a view from the map's points, with no query per view", async () => {
    const GERMANY = (town: string): PlaceNames => ({ town, subregion: "", region: "Bavaria", country: "Germany" });
    const pending = await pendingPlaces(t.db, 100);
    await applyPlaces(
      t.db,
      pending.map((p) => ({ ...p, place: p.latitude === null ? null : p.latitude > 50 ? GERMANY("Berlin") : p.latitude > 40 ? GERMANY("Munich") : null }))
    );
    const all = await localPlaces(t.db);
    const { places } = await localMapPoints(t.db);
    expect(places.names).toEqual([
      { country: "Germany", region: "Bavaria", town: "Munich" },
      { country: "Germany", region: "Bavaria", town: "Berlin" },
    ]);
    const newer = (a: { created_at: number | null }, b: { created_at: number | null }) => (a.created_at ?? 0) > (b.created_at ?? 0);
    const summary = (countries: Awaited<ReturnType<typeof localPlaces>>) =>
      countries.map((c) => [c.country, c.count, c.cover.name, c.towns.map((x) => [x.town, x.count, x.cover.name])]);
    expect(summary(placesInArea(all, places, AROUND_MUNICH, newer))).toEqual(summary(await localPlaces(t.db, {}, AROUND_MUNICH)));
    expect(summary(placesInArea(all, places, { south: -90, west: -180, north: 90, east: 180 }, newer))).toEqual(summary(all));
    expect(placesInArea(all, places, PACIFIC, newer)).toEqual([]);
  });
});

describe("the photos of a spot", () => {
  let t: TestDb;
  afterEach(() => t.close());

  it("are the photos of the spot's own points, newest first, and no neighbour's", async () => {
    t = createTestDb();
    const NEXT_DOOR: [number, number] = [MUNICH[0] + 0.00001, MUNICH[1]];
    await library(t, [
      ["a.jpg", "2023-07-01", MUNICH],
      ["b.jpg", "2023-07-03", [MUNICH[0] + 0.000001, MUNICH[1]]],
      ["c.jpg", "2023-07-02", NEXT_DOOR],
      ["d.jpg", "2023-07-04", BERLIN],
    ]);
    const { points } = await localMapPoints(t.db);
    const munich = points.filter(([lat]) => lat === MUNICH[0]);
    expect((await localMapSpot(t.db, munich)).map((r) => r.name)).toEqual(["b.jpg", "a.jpg"]);
    const both = points.filter(([lat]) => lat < 50);
    expect((await localMapSpot(t.db, both)).map((r) => r.name)).toEqual(["b.jpg", "c.jpg", "a.jpg"]);
    expect(await localMapSpot(t.db, [])).toEqual([]);
  });

  it("has no cap on how many photos it opens", async () => {
    t = createTestDb();
    const many = Array.from({ length: 5200 }, (_, i): [string, string, [number, number]] => [`p${i}.jpg`, "2023-07-01", MUNICH]);
    await library(t, many);
    const { points } = await localMapPoints(t.db);
    expect(points).toEqual([[...MUNICH, 5200]]);
    expect(await localMapSpot(t.db, points)).toHaveLength(5200);
  });

  it("bounds a spot's points with a metre to spare, in a loop that takes any number of points", () => {
    const b = mapPointBounds([[...MUNICH, 1], [...BERLIN, 1]]);
    expect(b?.south).toBeCloseTo(MUNICH[0] - 0.00002, 8);
    expect(b?.north).toBeCloseTo(BERLIN[0] + 0.00002, 8);
    expect(b?.west).toBeCloseTo(MUNICH[1] - 0.00002, 8);
    expect(b?.east).toBeCloseTo(BERLIN[1] + 0.00002, 8);
    const huge = Array.from({ length: 300_000 }, (_, i): LocalMapPoint => [(i % 170) - 85, (i % 350) - 175, 1]);
    expect(mapPointBounds(huge)).toEqual({ south: -85.00002, west: -175.00002, north: 84.00002, east: 174.00002 });
    expect(mapPointBounds([])).toBeNull();
  });
});

describe("stacked frames on the map", () => {
  let t: TestDb;
  const p = (name: string) => file(name).path;
  const layout: StackLayout = {
    variants: [{ assetId: p("d.cr3"), mainId: p("d.jpg") }],
    stacks: [{ id: `burst:${p("a.jpg")}`, kind: "burst", primaryId: p("b.jpg"), members: [p("a.jpg"), p("b.jpg"), p("c.jpg")] }],
  };
  const MUNICH_TOWN: PlaceNames = { town: "Munich", subregion: "", region: "Bavaria", country: "Germany" };
  beforeEach(async () => {
    t = createTestDb();
    await library(t, [
      ["a.jpg", "2023-07-01", MUNICH],
      ["b.jpg", "2023-07-02", MUNICH],
      ["c.jpg", "2023-07-03", MUNICH],
      ["d.jpg", "2023-07-04", BERLIN],
      ["d.cr3", "2023-07-04", BERLIN],
    ]);
    await writeStackLayout(t.db, { variants: [], stacks: [] }, layout);
  });
  afterEach(() => t.close());

  it("count a stack and a RAW+JPEG pair once, like the timeline", async () => {
    const { points, photoCount } = await localMapPoints(t.db);
    expect(points).toEqual([[...MUNICH, 1], [...BERLIN, 1]]);
    expect(photoCount).toBe((await localTimelinePage(t.db, { limit: 10 })).rows.length);
    expect((await localMapSpot(t.db, points)).map((r) => [r.name, r.stack_count])).toEqual([["d.jpg", null], ["b.jpg", 3]]);
    await applyPlaces(t.db, (await pendingPlaces(t.db, 100)).map((x) => ({ ...x, place: MUNICH_TOWN })));
    expect((await localPlaces(t.db)).map((c) => c.count)).toEqual([2]);
  });

  it("keep the members of an archived cover out, and show them when the cover is hidden", async () => {
    await setLocalArchived(t.db, [p("b.jpg")], true);
    expect((await localMapPoints(t.db)).points).toEqual([[...MUNICH, 1], [...BERLIN, 1]]);
    await setLocalHidden(t.db, [p("b.jpg")], true);
    expect((await localMapPoints(t.db)).points).toEqual([[...MUNICH, 2], [...BERLIN, 1]]);
  });

  it("put a stack whose cover has no position at its first member that has one", async () => {
    await applyFileMetadata(t.db, [meta(file("b.jpg"), "2023-07-02", null), meta(file("d.jpg"), "2023-07-04", null)]);
    const { points } = await localMapPoints(t.db);
    expect(points).toEqual([[...MUNICH, 1], [...BERLIN, 1]]);
    expect(names(await localMapSpot(t.db, points))).toEqual(["a.jpg", "d.cr3"]);
  });
});
