import { sql } from "drizzle-orm";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { addPhotosToAlbum, createAlbum, trashPhotos } from "../actions";
import { chunked, OUTBOX_CHUNK, pairedChunks } from "../chunks";
import { isArray, isRecord, parseJson } from "@/lib/guards";

const COUNT = 40_000;

function listed(rows: { payload: string }[], key: "imageHashes" | "photoIds"): string[] {
  return rows.flatMap((row) => {
    const payload = parseJson(row.payload);
    const values = isRecord(payload) ? payload[key] : null;
    return isArray(values) ? values.filter((v): v is string => typeof v === "string") : [];
  });
}

describe("a selection larger than SQLite's variable limit", () => {
  let t: TestDb;
  const ids = Array.from({ length: COUNT }, (_, i) => `p${i}`);
  const hashes = ids.map((id) => `hash-${id}`);

  beforeAll(async () => {
    t = createTestDb();
    await seedRemotePhotos(
      t.db,
      ids.map((id) => remotePhoto({ id, inTrashcan: true }))
    );
  });
  afterAll(() => t.close());

  it("restores every photo in one transaction, queued in rows of at most 5,000", async () => {
    await trashPhotos(t.db, { imageHashes: hashes, deleted: false });
    const left = await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM remote_photo WHERE in_trashcan = 1`);
    expect(left.c).toBe(0);
    const rows = await t.db.all<{ kind: string; payload: string }>(sql`SELECT kind, payload FROM outbox ORDER BY id`);
    expect(rows).toHaveLength(Math.ceil(COUNT / OUTBOX_CHUNK));
    const sent = listed(rows, "imageHashes");
    expect(sent).toEqual(hashes);
    expect(rows.every((row) => row.kind === "trash")).toBe(true);
    const base = await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM photo_edit_base`);
    expect(base.c).toBe(COUNT);
  });

  it("adds every photo to an album, and creates an album with all of them", async () => {
    await t.db.run(sql`DELETE FROM outbox WHERE true`);
    await t.db.run(
      sql`INSERT INTO user_album (id, title, owner_id, shared, favorited, cover_hash, photo_count) VALUES (5, 'All', 1, 0, 0, NULL, 0)`
    );
    await addPhotosToAlbum(t.db, { albumId: 5, title: "All", photoIds: ids, imageHashes: hashes });
    const album = await t.db.get<{ photo_count: number }>(sql`SELECT photo_count FROM user_album WHERE id = 5`);
    expect(album.photo_count).toBe(COUNT);

    const { tempId } = await createAlbum(t.db, { title: "Everything", photoIds: ids });
    const members = await t.db.get<{ c: number }>(
      sql`SELECT COUNT(*) AS c FROM user_album_photo WHERE album_id = ${tempId}`
    );
    expect(members.c).toBe(COUNT);
    const rows = await t.db.all<{ kind: string; payload: string }>(sql`SELECT kind, payload FROM outbox ORDER BY id`);
    const kinds = rows.map((row) => row.kind);
    const chunks = Math.ceil(COUNT / OUTBOX_CHUNK);
    expect(kinds).toEqual([
      ...Array<string>(chunks).fill("album_add"),
      "album_create",
      ...Array<string>(chunks - 1).fill("album_add"),
    ]);
    const created = listed(rows.slice(chunks), "photoIds");
    expect(created).toEqual(ids);
  });
});

describe("chunks", () => {
  it("splits into rows of at most the size, one empty row for nothing", () => {
    expect(chunked([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunked([], 2)).toEqual([[]]);
  });

  it("pairs ids and hashes row by row, never leaving a side empty", () => {
    expect(pairedChunks(["a", "b", "c"], ["x"], 2)).toEqual([
      { photoIds: ["a", "b"], imageHashes: ["x"] },
      { photoIds: ["c"], imageHashes: ["x"] },
    ]);
    expect(pairedChunks(["a"], [], 2)).toEqual([{ photoIds: ["a"], imageHashes: [] }]);
  });
});
