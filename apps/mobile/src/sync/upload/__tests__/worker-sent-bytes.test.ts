import { sql } from "drizzle-orm";
import { createTestDb, insertLocalAlbum, insertLocalAsset, type TestDb } from "@librephotos/local-db/testing";
import { enqueueBackups } from "@librephotos/local-db";
import { runUploadItem } from "../worker";
import type { UploadCompleteInput, UploadFileInput, UploadTransport } from "../transport";

class ReadingTransport implements UploadTransport {
  completes: UploadCompleteInput[] = [];
  constructor(private readonly measured: string) {}
  async exists() {
    return false;
  }
  async uploadFile(input: UploadFileInput) {
    return { uploadId: `up-${input.assetId}`, md5: this.measured };
  }
  async complete(input: UploadCompleteInput) {
    this.completes.push(input);
    return { photoId: "photo-1" };
  }
}

async function hashes(t: TestDb, id: string) {
  return t.db.get<{ hash: string | null; uploaded_hash: string | null }>(
    sql`SELECT hash, uploaded_hash FROM local_asset WHERE id = ${id}`
  );
}

describe("the hash of a photo after its upload", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await insertLocalAsset(t.db, { id: "a1", hash: "stripped7", createdAt: 1 });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await enqueueBackups(t.db);
  });
  afterEach(() => t.close());

  it("names the bytes the server got when the phone now reads the original", async () => {
    const transport = new ReadingTransport("original");
    const res = await runUploadItem(t.db, "a1", { userId: 7, transport, now: () => 1_000 });
    expect(res.uploaded).toBe(true);
    expect(transport.completes[0]).toMatchObject({ md5: "original" });
    expect(await hashes(t, "a1")).toEqual({ hash: "original7", uploaded_hash: "original7" });
  });

  it("stays as it was when the bytes did not change", async () => {
    await runUploadItem(t.db, "a1", { userId: 7, transport: new ReadingTransport("stripped"), now: () => 1_000 });
    expect(await hashes(t, "a1")).toEqual({ hash: "stripped7", uploaded_hash: "stripped7" });
  });
});
