import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { mirrorLocatedExtent, mirrorMapCells, mirrorSpotPhotos, parseCover } from "./mapCells";

const WORLD = { south: -85, west: -180, north: 85, east: 180 };

describe("map cells from the mirror", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seedRemotePhotos(t.db, [
      remotePhoto({ id: "a", latitude: 52.52, longitude: 13.405, timestamp: Date.UTC(2023, 0, 1) }),
      remotePhoto({ id: "b", latitude: 52.5201, longitude: 13.4051, timestamp: Date.UTC(2024, 5, 1) }),
      remotePhoto({ id: "c", latitude: -33.86, longitude: 151.21 }),
      remotePhoto({ id: "hidden", latitude: 52.52, longitude: 13.405, hidden: true }),
      remotePhoto({ id: "trashed", latitude: 52.52, longitude: 13.405, inTrashcan: true }),
      remotePhoto({ id: "shared", latitude: 52.52, longitude: 13.405, ownerId: 2 }),
      remotePhoto({ id: "nowhere" }),
    ]);
  });
  afterEach(() => t.close());

  it("groups my visible located photos into cells with the newest as cover", async () => {
    const cells = await mirrorMapCells(t.db, 1, WORLD, 3);
    expect(cells.map((c) => c.count).sort()).toEqual([1, 2]);
    const berlin = cells.find((c) => c.count === 2);
    expect(berlin?.cover).toEqual({ photoId: "b", imageHash: "hash-b", type: "image" });
    expect(berlin?.bounds.south).toBeCloseTo(52.52, 6);
    expect(berlin?.bounds.north).toBeCloseTo(52.5201, 6);
  });

  it("keeps to the view, across the antimeridian too", async () => {
    const europe = await mirrorMapCells(t.db, 1, { south: 40, west: 0, north: 60, east: 30 }, 6);
    expect(europe.map((c) => c.count)).toEqual([2]);
    const pacific = await mirrorMapCells(t.db, 1, { south: -40, west: 150, north: -20, east: 200 }, 6);
    expect(pacific.map((c) => c.count)).toEqual([1]);
  });

  it("measures the extent of my located photos", async () => {
    const extent = await mirrorLocatedExtent(t.db, 1);
    expect(extent?.count).toBe(3);
    expect(extent?.south).toBeCloseTo(-33.86, 6);
    expect(await mirrorLocatedExtent(t.db, 99)).toBeNull();
  });

  it("lists a spot's photos newest first with the total", async () => {
    const spot = await mirrorSpotPhotos(t.db, 1, { south: 52.52, west: 13.405, north: 52.5201, east: 13.4051 });
    expect(spot.total).toBe(2);
    expect(spot.photos.map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("reads the packed cover and refuses a broken one", () => {
    expect(parseCover("000|id|hash|video")).toEqual({ photoId: "id", imageHash: "hash", type: "video" });
    expect(parseCover(null)).toBeNull();
    expect(parseCover("broken")).toBeNull();
  });
});
