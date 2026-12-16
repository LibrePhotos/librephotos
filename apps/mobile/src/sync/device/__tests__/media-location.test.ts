import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { syncDeviceMedia } from "../media-sync";
import { getMediaAccess, getMediaLocation } from "../media-store";
import { FakeMedia, asset } from "./fake-media";

describe("a phone that keeps the location of its photos from the app", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  function phoneWithoutLocation(): FakeMedia {
    const media = new FakeMedia();
    media.permission = { granted: true, canAskAgain: true, accessPrivileges: "all", location: false };
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100 })]);
    return media;
  }

  it("asks for the location and still backs the photos up when the phone says no", async () => {
    const media = phoneWithoutLocation();
    const res = await syncDeviceMedia(t.db, media, { now: 1_000 });
    expect(media.requestCount).toBe(1);
    expect(res.added).toBe(1);
    expect(await getMediaAccess(t.db)).toBe("all");
    expect(await getMediaLocation(t.db)).toBe(false);
  });

  it("keeps scanning when the phone cannot ask now", async () => {
    const media = phoneWithoutLocation();
    media.requestPermissions = async () => {
      throw new Error("no activity to ask from");
    };
    const res = await syncDeviceMedia(t.db, media, { now: 1_000 });
    expect(res.added).toBe(1);
    expect(await getMediaLocation(t.db)).toBe(false);
  });

  it("notes the location as readable once it is allowed", async () => {
    const media = phoneWithoutLocation();
    media.requestPermissions = async () => ({ ...media.permission, location: true });
    await syncDeviceMedia(t.db, media, { now: 1_000 });
    expect(await getMediaLocation(t.db)).toBe(true);
  });

  it("does not ask again when the phone will not show the question", async () => {
    const media = phoneWithoutLocation();
    media.permission = { ...media.permission, canAskAgain: false };
    await syncDeviceMedia(t.db, media, { now: 1_000 });
    expect(media.requestCount).toBe(0);
  });

  it("does not ask when the location is readable", async () => {
    const media = new FakeMedia();
    media.setAlbum("cam", "Camera", [asset("a1")]);
    await syncDeviceMedia(t.db, media, { now: 1_000 });
    expect(media.requestCount).toBe(0);
    expect(await getMediaLocation(t.db)).toBe(true);
  });
});
