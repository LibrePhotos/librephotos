import { sql } from "drizzle-orm";
import { expectedServerAlbums } from "../queries/album-edits";
import { captionSentSql, getPhotoDetail, putPhotoDetail, setCachedCaptionSql } from "../queries/detail";
import { clearEntity, clearMirror } from "../reset";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "../testing";
import { upsertPersons, upsertUserAlbums } from "../writers";

type OutboxState = "pending" | "inflight" | "failed";

describe("edits waiting in the outbox against a page from the server", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  const queue = (kind: string, payload: object, state: OutboxState = "pending") =>
    t.db.run(
      sql`INSERT INTO outbox (created_at, kind, payload, state) VALUES (100, ${kind}, ${JSON.stringify(payload)}, ${state})`
    );

  const pageWith = (id: number, over: { title?: string; photoIds?: string[]; coverHash?: string | null } = {}) =>
    upsertUserAlbums(t.db, [
      {
        id,
        title: over.title ?? "From the server",
        ownerId: 1,
        shared: false,
        favorited: false,
        coverHash: over.coverHash ?? null,
        photoCount: over.photoIds?.length ?? 0,
        createdOn: 1,
        lastModified: 1,
        photoIds: over.photoIds ?? [],
      },
    ]);

  const album = (id: number) =>
    t.db.get<{ title: string; cover_hash: string | null; photo_count: number } | undefined>(
      sql`SELECT title, cover_hash, photo_count FROM user_album WHERE id = ${id}`
    );

  const photosOf = async (id: number) =>
    (
      await t.db.all<{ photo_id: string }>(
        sql`SELECT photo_id FROM user_album_photo WHERE album_id = ${id} ORDER BY photo_id`
      )
    ).map((r) => r.photo_id);

  it("keeps the last title, cover, added and removed photos of an album", async () => {
    await queue("album_add", { albumId: 1, photoIds: ["p2", "p3"] }, "failed");
    await queue("album_remove", { albumId: 1, photoIds: ["p1", "p3"] });
    await queue("album_rename", { albumId: 1, title: "First name" }, "inflight");
    await queue("album_rename", { albumId: 1, title: "Second name" });
    await queue("album_cover", { albumId: 1, imageHash: "h2" });

    await pageWith(1, { photoIds: ["p1", "p4"] });
    await pageWith(2, { title: "Other", photoIds: ["p1"] });

    expect(await photosOf(1)).toEqual(["p2", "p4"]);
    expect(await album(1)).toEqual({ title: "Second name", cover_hash: "h2", photo_count: 2 });
    expect(await photosOf(2)).toEqual(["p1"]);
    expect(await album(2)).toEqual({ title: "Other", cover_hash: null, photo_count: 1 });
  });

  it("does not bring a deleted album back", async () => {
    await queue("album_delete", { albumId: 1 }, "failed");
    await pageWith(1, { photoIds: ["p1"] });

    expect(await album(1)).toBeUndefined();
    expect(await photosOf(1)).toEqual([]);
  });

  it("takes the server's version once the edit is sent", async () => {
    await queue("album_rename", { albumId: 1, title: "Mine" });
    await t.db.run(sql`DELETE FROM outbox WHERE true`);
    await pageWith(1);

    expect(await album(1)).toMatchObject({ title: "From the server" });
  });

  it("keeps the new name of a person", async () => {
    await queue("person_rename", { personId: 3, name: "Ada" }, "failed");
    await upsertPersons(t.db, [
      { id: 3, name: "Unknown", kind: "user", faceCount: 1, coverPhotoHash: null, lastModified: 1 },
      { id: 4, name: "Bob", kind: "user", faceCount: 1, coverPhotoHash: null, lastModified: 1 },
    ]);

    expect(await t.db.all(sql`SELECT id, name FROM person ORDER BY id`)).toEqual([
      { id: 3, name: "Ada" },
      { id: 4, name: "Bob" },
    ]);
  });

  it("keeps an album made offline when the albums or the whole mirror are read again", async () => {
    await pageWith(-1, { title: "Made offline", photoIds: ["p1"] });
    await pageWith(5);

    await clearEntity(t.db, "user_album");
    expect(await t.db.all(sql`SELECT id FROM user_album`)).toEqual([{ id: -1 }]);
    expect(await photosOf(-1)).toEqual(["p1"]);

    await clearMirror(t.db);
    expect(await album(-1)).toMatchObject({ title: "Made offline" });
    expect(await photosOf(-1)).toEqual(["p1"]);
  });

  it("expects the server to lack albums made offline and to still have albums deleted offline", async () => {
    await pageWith(1);
    await pageWith(-1);
    expect(await expectedServerAlbums(t.db)).toEqual({ least: 1, most: 1 });

    await queue("album_delete", { albumId: 2 }, "failed");
    await queue("album_delete", { albumId: 2 });
    await queue("album_delete", { albumId: -2 });
    expect(await expectedServerAlbums(t.db)).toEqual({ least: 1, most: 2 });
  });
});

describe("the cached photo details against a caption on its way", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "h1" })]);
  });
  afterEach(() => t.close());

  const answer = (caption: string) => JSON.stringify({ camera: "Pixel", captions_json: { user_caption: caption, im2txt: "a dog" } });

  const cached = async (): Promise<unknown> => JSON.parse((await getPhotoDetail(t.db, "p1"))?.payload ?? "null");

  const saveCaption = async (caption: string, now: number) => {
    await t.db.run(setCachedCaptionSql("h1", caption, now));
    await t.db.run(
      sql`INSERT INTO outbox (created_at, kind, payload) VALUES (${now}, 'caption', ${JSON.stringify({ imageHash: "h1", caption })})`
    );
  };

  it("keeps the saved caption in an answer that arrives before it is sent", async () => {
    await putPhotoDetail(t.db, "p1", answer("Old"), 100);
    await saveCaption("New", 200);
    await putPhotoDetail(t.db, "p1", answer("Old"), 300);

    expect(await cached()).toEqual({ camera: "Pixel", captions_json: { user_caption: "New", im2txt: "a dog" } });
  });

  it("ignores an answer asked for before the caption was saved, even when the caption is sent by then", async () => {
    await putPhotoDetail(t.db, "p1", answer("Old"), 100);
    await saveCaption("New", 200);
    await t.db.run(sql`DELETE FROM outbox WHERE true`);
    expect(await putPhotoDetail(t.db, "p1", answer("Old"), 150)).toBe(false);
    expect(await cached()).toMatchObject({ captions_json: { user_caption: "New" } });

    expect(await putPhotoDetail(t.db, "p1", answer("Changed on the web"), 300)).toBe(true);
    expect(await cached()).toMatchObject({ captions_json: { user_caption: "Changed on the web" } });
  });

  it("ignores an answer asked for while the caption was on its way and received after it was sent", async () => {
    await putPhotoDetail(t.db, "p1", answer("Old"), 100);
    await saveCaption("New", 200);
    const { id } = await t.db.get<{ id: number }>(sql`SELECT id FROM outbox`);
    await t.db.run(captionSentSql(id, 400));
    await t.db.run(sql`DELETE FROM outbox WHERE true`);
    await putPhotoDetail(t.db, "p1", answer("Old"), 300);

    expect(await cached()).toMatchObject({ captions_json: { user_caption: "New" } });
  });

  it("adds the caption to details without any captions", async () => {
    await putPhotoDetail(t.db, "p1", JSON.stringify({ camera: "Pixel", captions_json: null }), 100);
    await saveCaption("New", 200);

    expect(await cached()).toEqual({ camera: "Pixel", captions_json: { user_caption: "New" } });
  });

  it("takes a new answer when the phone's clock was set back", async () => {
    await putPhotoDetail(t.db, "p1", answer("Old"), Date.now() + 86_400_000);
    await putPhotoDetail(t.db, "p1", answer("Current"), Date.now());

    expect(await cached()).toMatchObject({ captions_json: { user_caption: "Current" } });
  });
});
