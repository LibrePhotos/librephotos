import { sql } from "drizzle-orm";
import { createTestDb, insertLocalAlbum, insertLocalAsset, type TestDb } from "@librephotos/local-db/testing";
import { enqueueBackups, MAX_ATTEMPTS, nextEligible, UPLOAD_TOO_LARGE } from "@librephotos/local-db";
import { runUploadQueue } from "../worker";
import {
  HttpError,
  type UploadCompleteInput,
  type UploadFileInput,
  type UploadResume,
  type UploadTransport,
} from "../transport";

class PartTransport implements UploadTransport {
  uploads: UploadFileInput[] = [];
  parts: UploadResume[] = [];
  failAfterParts: Error | null = null;
  completeError: Error | null = null;

  exists(): Promise<boolean> {
    return Promise.resolve(false);
  }

  async uploadFile(input: UploadFileInput) {
    this.uploads.push(input);
    for (const part of this.parts) await input.onChunk?.(part);
    const uploadId = this.parts.at(-1)?.uploadId ?? input.resume?.uploadId ?? "u1";
    if (this.failAfterParts) throw this.failAfterParts;
    return { uploadId, md5: "m1" };
  }

  complete(_input: UploadCompleteInput) {
    if (this.completeError) return Promise.reject(this.completeError);
    return Promise.resolve({ photoId: "p1" });
  }
}

async function seed(t: TestDb): Promise<void> {
  await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
  await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
  await enqueueBackups(t.db);
}

async function rowOf(t: TestDb) {
  return await t.db.get<{ state: string; attempts: number; last_error: string | null; upload_id: string | null; upload_offset: number }>(
    sql`SELECT state, attempts, last_error, upload_id, upload_offset FROM upload_queue WHERE asset_id = 'a1'`
  );
}

describe("upload worker with parts", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  it("stores each acknowledged part and resumes from it on the next attempt", async () => {
    await seed(t);
    const transport = new PartTransport();
    transport.parts = [{ uploadId: "u1", offset: 10 }, { uploadId: "u1", offset: 20 }];
    transport.failAfterParts = new Error("network down");

    await runUploadQueue(t.db, { userId: 1, transport, now: () => 1_000, backoffBase: 1 });

    expect(await rowOf(t)).toMatchObject({ state: "failed", attempts: 1, upload_id: "u1", upload_offset: 20 });

    transport.failAfterParts = null;
    transport.parts = [];
    await runUploadQueue(t.db, { userId: 1, transport, now: () => 10_000 });

    expect(transport.uploads[1].resume).toEqual({ uploadId: "u1", offset: 20 });
    expect(await rowOf(t)).toMatchObject({ state: "done", upload_id: null, upload_offset: 0 });
  });

  it("gives up on a 413 at once with a reason the Backup screen names", async () => {
    await seed(t);
    const transport = new PartTransport();
    transport.failAfterParts = new HttpError("upload failed: HTTP 413", 413);

    const res = await runUploadQueue(t.db, { userId: 1, transport, now: () => 1_000 });

    expect(res.failed).toBe(1);
    expect(await rowOf(t)).toMatchObject({ state: "failed", attempts: MAX_ATTEMPTS, last_error: UPLOAD_TOO_LARGE });
    expect(await nextEligible(t.db, Number.MAX_SAFE_INTEGER)).toBeNull();
    await runUploadQueue(t.db, { userId: 1, transport, now: () => Number.MAX_SAFE_INTEGER });
    expect(transport.uploads).toHaveLength(1);
  });

  it.each([
    [400, "md5 checksum does not match"],
    [400, "Upload has already been marked as complete"],
    [404, "Not found."],
    [410, "Upload has expired"],
  ])("forgets the stored upload when the completion answers %i %s", async (status, detail) => {
    await seed(t);
    const transport = new PartTransport();
    transport.parts = [{ uploadId: "u1", offset: 10 }];
    transport.completeError = new HttpError(`complete failed: HTTP ${status}: ${detail}`, status, detail);

    await runUploadQueue(t.db, { userId: 1, transport, now: () => 1_000 });

    expect(await rowOf(t)).toMatchObject({ state: "failed", upload_id: null, upload_offset: 0 });
  });

  it.each([
    [400, "No scan directory configured"],
    [403, "Token has expired"],
    [408, ""],
    [429, "Request was throttled."],
    [502, ""],
  ])("keeps the stored upload when the completion answers %i %s", async (status, detail) => {
    await seed(t);
    const transport = new PartTransport();
    transport.parts = [{ uploadId: "u1", offset: 10 }];
    transport.completeError = new HttpError(`complete failed: HTTP ${status}`, status, detail);

    await runUploadQueue(t.db, { userId: 1, transport, now: () => 1_000 });

    expect(await rowOf(t)).toMatchObject({ upload_id: "u1", upload_offset: 10 });
  });
});
