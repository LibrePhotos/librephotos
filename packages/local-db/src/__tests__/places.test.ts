import { addFolderRoot, applyFileMetadata, localTimelinePage, upsertWalkedFiles, type FileMetadata, type WalkedFile } from "../queries/library";
import { localAssetEdits, setLocalAssetEdits } from "../queries/local-edits";
import { localSearchSuggestions, searchLocalAssets } from "../queries/local-search";
import {
  applyPlaces,
  countPendingPlaces,
  countWithPosition,
  hasPosition,
  localAssetPlace,
  localPlaces,
  pendingPlaces,
  placeLabel,
  placeLevels,
  requestPlaceLookups,
  type PendingPlace,
  type PlaceNames,
} from "../queries/places";
import { localAssetByUri } from "../queries/library";
import { setLocalArchived, setLocalHidden, trashLocalAssets } from "../queries/local-flags";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "C:\\Pictures";
const root = { id: "root-1", path: ROOT };

const ZERMATT: PlaceNames = { town: "Zermatt", subregion: "Visp District", region: "Valais", country: "Switzerland" };
const TASCH: PlaceNames = { town: "Täsch", subregion: "Visp District", region: "Valais", country: "Switzerland" };
const LISBON: PlaceNames = { town: "Lisbon", subregion: "Lisbon", region: "Lisbon", country: "Portugal" };

function file(name: string): WalkedFile {
  return { path: `${ROOT}\\${name}`, folder: ROOT, name, size: 1000, mtimeMs: Date.UTC(2023, 0, 1), kind: "image" };
}

function meta(f: WalkedFile, day: string, lat: number | null, lon: number | null): FileMetadata {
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
    lat,
    lon,
  };
}

const matterhorn = file("matterhorn.jpg");
const village = file("village.jpg");
const tram = file("tram.jpg");
const ocean = file("ocean.jpg");
const desk = file("desk.jpg");

const NAMES: Record<string, PlaceNames | null> = {
  "46.02,7.75": ZERMATT,
  "46.03,7.75": ZERMATT,
  "46.08,7.77": TASCH,
  "38.72,-9.14": LISBON,
};

const lookUp = (rows: readonly PendingPlace[]) =>
  rows.map((r) => ({ ...r, place: r.latitude === null ? null : (NAMES[`${r.latitude},${r.longitude}`] ?? null) }));

describe("places of local files", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...root, title: "Pictures", backup: false });
    await upsertWalkedFiles(t.db, root, [matterhorn, village, tram, ocean, desk]);
    await applyFileMetadata(t.db, [
      meta(matterhorn, "2023-07-01", 46.02, 7.75),
      meta(village, "2023-07-02", 46.03, 7.75),
      meta(tram, "2022-05-01", 38.72, -9.14),
      meta(ocean, "2022-05-03", 40, -35),
      meta(desk, "2021-01-01", null, null),
    ]);
  });
  afterEach(() => t.close());

  const geocode = async () => {
    for (;;) {
      const rows = await pendingPlaces(t.db, 2);
      if (rows.length === 0) return;
      await applyPlaces(t.db, lookUp(rows));
    }
  };
  const names = async (q: string) => (await searchLocalAssets(t.db, q)).map((r) => r.name).sort();

  it("names the levels finest first, each name once, like the server", () => {
    expect(placeLevels(ZERMATT)).toEqual(["Zermatt", "Visp District", "Valais", "Switzerland"]);
    expect(placeLabel(LISBON)).toBe("Lisbon, Portugal");
    expect(placeLabel({ town: "Berlin", subregion: "", region: "State of Berlin", country: "Germany" })).toBe("Berlin, State of Berlin, Germany");
    expect(hasPosition({ latitude: 0, longitude: 0 })).toBe(false);
    expect(hasPosition({ latitude: 0, longitude: 1 })).toBe(true);
  });

  it("looks up every file with a position once and keeps the names", async () => {
    expect(await countPendingPlaces(t.db)).toBe(4);
    await geocode();
    expect(await countPendingPlaces(t.db)).toBe(0);
    expect(await localAssetPlace(t.db, matterhorn.path)).toEqual({ ...ZERMATT, label: "Zermatt, Visp District, Valais, Switzerland" });
    expect(await localAssetPlace(t.db, ocean.path)).toBeNull();
    expect(await localAssetPlace(t.db, desk.path)).toBeNull();
  });

  it("finds files by their place words and suggests the town and the country", async () => {
    await geocode();
    expect(await names("zermatt")).toEqual(["matterhorn.jpg", "village.jpg"]);
    expect(await names("visp")).toEqual(["matterhorn.jpg", "village.jpg"]);
    expect(await names("lisbon portugal")).toEqual(["tram.jpg"]);
    const town = await localSearchSuggestions(t.db, "zer");
    expect(town.places).toEqual([{ country: "Switzerland", region: "Valais", town: "Zermatt", label: "Zermatt", count: 2 }]);
    const country = await localSearchSuggestions(t.db, "switz");
    expect(country.places).toEqual([{ country: "Switzerland", label: "Switzerland", count: 2 }]);
  });

  it("filters by country and town", async () => {
    await geocode();
    const of = async (place: { country: string; region?: string; town?: string }) =>
      (await searchLocalAssets(t.db, "", { filter: { place } })).map((r) => r.name).sort();
    expect(await of({ country: "Switzerland" })).toEqual(["matterhorn.jpg", "village.jpg"]);
    expect(await of({ country: "Switzerland", region: "Valais", town: "Zermatt" })).toEqual(["matterhorn.jpg", "village.jpg"]);
    expect(await of({ country: "Portugal", town: "Zermatt" })).toEqual([]);
  });

  it("lists countries and towns with a count and the newest photo as cover", async () => {
    await geocode();
    const places = await localPlaces(t.db);
    expect(places.map((c) => [c.country, c.count, c.cover.name])).toEqual([
      ["Switzerland", 2, "village.jpg"],
      ["Portugal", 1, "tram.jpg"],
    ]);
    expect(places[0]?.towns.map((p) => [p.town, p.region, p.count, p.cover.name])).toEqual([["Zermatt", "Valais", 2, "village.jpg"]]);
  });

  it("leaves hidden and trashed photos out of places and keeps archived ones, like the web", async () => {
    await geocode();
    const id = async (f: WalkedFile) => (await localAssetByUri(t.db, f.path))?.id ?? "";
    await setLocalHidden(t.db, [await id(village)], true);
    await trashLocalAssets(t.db, [await id(tram)], 1);
    await setLocalArchived(t.db, [await id(matterhorn)], true);
    const places = await localPlaces(t.db);
    expect(places.map((c) => [c.country, c.count, c.cover.name])).toEqual([["Switzerland", 1, "matterhorn.jpg"]]);
  });

  it("looks a moved file up again and drops a place whose file lost its position", async () => {
    await geocode();
    await applyFileMetadata(t.db, [meta(village, "2023-07-02", 46.08, 7.77), meta(tram, "2022-05-01", null, null)]);
    expect(await localAssetPlace(t.db, village.path)).toBeNull();
    expect((await localPlaces(t.db)).map((c) => c.country)).toEqual(["Switzerland"]);
    expect(await countPendingPlaces(t.db)).toBe(2);
    const zermatt = await searchLocalAssets(t.db, "", { filter: { place: { country: "Switzerland", town: "Zermatt" } } });
    expect(zermatt.map((r) => r.name)).toEqual(["matterhorn.jpg"]);
    expect((await localSearchSuggestions(t.db, "zer")).places).toEqual([
      { country: "Switzerland", region: "Valais", town: "Zermatt", label: "Zermatt", count: 1 },
    ]);
    await geocode();
    expect((await localAssetPlace(t.db, village.path))?.town).toBe("Täsch");
    expect(await localAssetPlace(t.db, tram.path)).toBeNull();
    expect(await names("lisbon")).toEqual([]);
  });

  it("writes no place for a position that changed while it was looked up", async () => {
    const claimed = await pendingPlaces(t.db, 10);
    await applyFileMetadata(t.db, [meta(matterhorn, "2023-07-01", 38.72, -9.14)]);
    await applyPlaces(t.db, lookUp(claimed));
    expect(await localAssetPlace(t.db, matterhorn.path)).toBeNull();
    expect((await pendingPlaces(t.db, 10)).map((r) => r.id)).toEqual([matterhorn.path]);
    await geocode();
    expect((await localAssetPlace(t.db, matterhorn.path))?.town).toBe("Lisbon");
  });

  it("settles a position that came back a hair off from the round trip", async () => {
    const rows = await pendingPlaces(t.db, 10);
    await applyPlaces(
      t.db,
      lookUp(rows).map((r) => ({ ...r, latitude: r.latitude === null ? null : r.latitude * (1 + Number.EPSILON) }))
    );
    expect(await countPendingPlaces(t.db)).toBe(0);
  });

  it("counts the chosen files that have a position", async () => {
    expect(await countWithPosition(t.db, [matterhorn.path, desk.path, ocean.path, "C:\\missing.jpg"])).toBe(2);
    expect(await countWithPosition(t.db, [])).toBe(0);
  });

  it("looks everything up again on request, showing the older names meanwhile", async () => {
    await geocode();
    await applyFileMetadata(t.db, [meta(ocean, "2022-05-03", 46.03, 7.75)]);
    await requestPlaceLookups(t.db);
    expect(await localAssetPlace(t.db, ocean.path)).toBeNull();
    await applyFileMetadata(t.db, [meta(ocean, "2022-05-03", 40, -35)]);
    expect(await localAssetPlace(t.db, ocean.path)).toBeNull();
    expect((await pendingPlaces(t.db, 10)).map((r) => r.id)).toContain(ocean.path);
    await applyFileMetadata(t.db, [meta(ocean, "2022-05-03", 46.03, 7.75)]);
    await geocode();
    expect((await localAssetPlace(t.db, ocean.path))?.town).toBe("Zermatt");
    await requestPlaceLookups(t.db);
    expect(await countPendingPlaces(t.db)).toBe(4);
    expect((await localAssetPlace(t.db, matterhorn.path))?.town).toBe("Zermatt");
    expect((await localPlaces(t.db)).map((c) => c.country)).toEqual(["Switzerland", "Portugal"]);
    await applyFileMetadata(t.db, [meta(tram, "2022-05-01", null, null)]);
    expect(await localAssetPlace(t.db, tram.path)).toBeNull();
    expect((await localPlaces(t.db)).map((c) => c.country)).toEqual(["Switzerland"]);
    await applyFileMetadata(t.db, [meta(village, "2023-07-02", 46.08, 7.77)]);
    expect(await localAssetPlace(t.db, village.path)).toBeNull();
    expect(await countPendingPlaces(t.db)).toBe(4);
    await geocode();
    expect(await countPendingPlaces(t.db)).toBe(0);
    expect((await localAssetPlace(t.db, matterhorn.path))?.town).toBe("Zermatt");
    expect((await localAssetPlace(t.db, village.path))?.town).toBe("Täsch");
    expect(await names("lisbon")).toEqual([]);
  });

  it("reads pending rows through the partial index", () => {
    const plan = t.sqlite
      .prepare(
        "EXPLAIN QUERY PLAN SELECT la.id FROM local_asset la WHERE (la.latitude IS NOT la.geocoded_lat OR la.longitude IS NOT la.geocoded_lon) LIMIT 5"
      )
      .all()
      .map((r) => JSON.stringify(r))
      .join("\n");
    expect(plan).toContain("idx_local_asset_place_pending");
  });

  it("lists files without a position in their own view, once their metadata was read", async () => {
    const page = await localTimelinePage(t.db, { limit: 10, view: "nolocation" });
    expect(page.rows.map((r) => r.name)).toEqual(["desk.jpg"]);
    await upsertWalkedFiles(t.db, root, [file("new.jpg")]);
    expect((await localTimelinePage(t.db, { limit: 10, view: "nolocation" })).rows.map((r) => r.name)).toEqual(["desk.jpg"]);
  });

  it("sets and clears a location as an edit, and an app-only location survives a metadata read", async () => {
    await setLocalAssetEdits(t.db, desk.path, { location: { lat: 46.02, lon: 7.75 } }, { appOnly: false });
    expect((await localAssetEdits(t.db, desk.path))?.location).toEqual({ lat: 46.02, lon: 7.75 });
    await geocode();
    expect((await localAssetPlace(t.db, desk.path))?.town).toBe("Zermatt");
    await setLocalAssetEdits(t.db, matterhorn.path, { location: null }, { appOnly: true });
    await applyFileMetadata(t.db, [meta(matterhorn, "2023-07-01", 46.02, 7.75)]);
    const edits = await localAssetEdits(t.db, matterhorn.path);
    expect(edits?.location).toBeNull();
    expect(edits?.appOnly).toEqual(["location"]);
    await expect(setLocalAssetEdits(t.db, desk.path, { location: { lat: 91, lon: 0 } }, { appOnly: false })).rejects.toThrow();
  });
});
