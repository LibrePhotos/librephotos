import { sql } from "drizzle-orm";
import { runBatch } from "../batch";
import { META_FAVORITE_MIN_RATING, setMetaNumber } from "../queries/app-meta";
import { reapplyPhotoEditsSql, refreshPhotoEditBaseSql, revertPhotoEditSql } from "../queries/photo-edits";
import { clearEntity, clearMirror } from "../reset";
import { createTestDb, remotePhoto, type TestDb } from "../testing";
import { upsertRemotePhotos, upsertRemotePhotosSql } from "../writers";

describe("pending photo edits during a mirror rebuild", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  const queue = (kind: string, payload: object, state = "pending") =>
    t.db.run(sql`INSERT INTO outbox (created_at, kind, payload, state)
                 VALUES (100, ${kind}, ${JSON.stringify(payload)}, ${state})`);

  const editedFields = (id: string) =>
    t.db.get(sql`SELECT rating, is_favorite, hidden, archived, in_trashcan FROM remote_photo WHERE id = ${id}`);

  it.each(["repair", "expired cursor", "changed favorite threshold"])("restores queued edits after %s", async (reason) => {
    const photo = remotePhoto({ rating: 1 });
    const other = remotePhoto({ rating: 2 });
    const hash = photo.imageHash;
    await upsertRemotePhotos(t.db, [photo, other]);

    await queue("favorite", { imageHashes: [hash], favorite: true }, "failed");
    await queue("rating", { imageHash: hash, rating: 3 }, "inflight");
    await queue("trash", { imageHashes: [hash], deleted: true });
    await queue("hide", { imageHashes: [hash], hidden: true });
    await queue("archive", { imageHashes: [hash], archived: true });
    await queue("rating", { imageHash: hash, rating: 5 }, "done");

    if (reason === "expired cursor") await clearEntity(t.db, "photo");
    else await clearMirror(t.db);
    if (reason === "changed favorite threshold") await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 3);

    await upsertRemotePhotos(t.db, [photo, other]);
    expect(await editedFields(photo.id)).toEqual({
      rating: 3,
      is_favorite: reason === "changed favorite threshold" ? 1 : 0,
      hidden: 1,
      archived: 1,
      in_trashcan: 1,
    });
    expect(await editedFields(other.id)).toMatchObject({ rating: 2, in_trashcan: 0 });

    await t.db.run(sql`DELETE FROM outbox WHERE kind IN ('favorite', 'rating', 'trash')`);
    await runBatch(t.db, [
      ...revertPhotoEditSql({ kind: "rating", imageHashes: [hash] }),
      ...revertPhotoEditSql({ kind: "trash", imageHashes: [hash] }),
    ]);
    expect(await editedFields(photo.id)).toEqual({ rating: 1, is_favorite: 0, hidden: 1, archived: 1, in_trashcan: 0 });
  });

  it("uses the current threshold for a queued favorite on a rebuilt row", async () => {
    const photo = remotePhoto();
    await queue("rating", { imageHash: photo.imageHash, rating: 2 });
    await queue("favorite", { imageHashes: [photo.imageHash], favorite: true });
    await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 5);

    await upsertRemotePhotos(t.db, [photo]);
    expect(await editedFields(photo.id)).toMatchObject({ rating: 5, is_favorite: 1 });
  });

  it("reads a large queued edit once per page instead of once per photo", async () => {
    const photos = Array.from({ length: 1000 }, (_, i) => remotePhoto({ imageHash: `page${i}` }));
    const elsewhere = Array.from({ length: 2000 }, (_, i) => `elsewhere${i}`);
    await queue("trash", { imageHashes: [...photos.map((p) => p.imageHash), ...elsewhere], deleted: true });

    await upsertRemotePhotos(t.db, photos);
    expect(await t.db.get(sql`SELECT COUNT(*) AS trashed FROM remote_photo WHERE in_trashcan = 1`)).toEqual({
      trashed: 1000,
    });
    expect(await t.db.get(sql`SELECT COUNT(*) AS saved FROM photo_edit_base`)).toEqual({ saved: 1000 });

    for (const statement of [...reapplyPhotoEditsSql(photos), ...refreshPhotoEditBaseSql(photos)]) {
      const plan = await t.db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${statement}`);
      expect(plan.map((step) => step.detail)).not.toContainEqual(expect.stringContaining("CORRELATED"));
    }
  });

  it("keeps a large queued edit on a normal pull, reading it once per page", async () => {
    const photos = Array.from({ length: 1000 }, (_, i) => remotePhoto({ imageHash: `pull${i}`, rating: 1 }));
    const elsewhere = Array.from({ length: 2000 }, (_, i) => `elsewhere${i}`);
    await upsertRemotePhotos(t.db, photos);
    await queue("trash", { imageHashes: [...photos.map((p) => p.imageHash), ...elsewhere], deleted: true });
    await t.db.run(sql`UPDATE remote_photo SET in_trashcan = 1`);

    const pulled = photos.map((p) => ({ ...p, rating: 4 }));
    await upsertRemotePhotos(t.db, pulled);
    expect(await t.db.get(sql`SELECT COUNT(*) AS kept FROM remote_photo WHERE in_trashcan = 1 AND rating = 4`)).toEqual({
      kept: 1000,
    });

    const statements = upsertRemotePhotosSql(pulled);
    expect(statements).toHaveLength(4);
    const plan = await t.db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${statements[0]}`);
    expect(plan.map((step) => step.detail)).not.toContainEqual(expect.stringContaining("CORRELATED"));
  });
});
