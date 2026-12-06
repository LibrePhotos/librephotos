import { sql } from "drizzle-orm";
import { ApiError, type SyncPhotosResponse } from "@librephotos/api-client";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { getSyncState, recentSyncLog, setMetaNumber, META_FAVORITE_MIN_RATING } from "@librephotos/local-db";
import { needsInitialSeed, syncAll } from "../orchestrator";
import { pullEntity } from "../remote/delta";
import type { SyncPullParams } from "../remote/source";
import { FakeSource, decodeCursor, emptyStore, keysetPage, photoItem } from "./fake-source";

class ItemHorizonSource extends FakeSource {
  constructor(
    store: ReturnType<typeof emptyStore>,
    private readonly horizon: number
  ) {
    super(store);
  }

  override photos(p: SyncPullParams): Promise<SyncPhotosResponse> {
    this.calls.photo = (this.calls.photo ?? 0) + 1;
    if (p.cursor) {
      const lastModified = Number(Buffer.from(p.cursor, "base64").toString("utf8").split("|")[0]);
      if (lastModified < this.horizon) {
        return Promise.reject(new ApiError(410, "/sync/photos/", "cursor_expired", { error: "cursor_expired" }));
      }
    }
    return Promise.resolve(keysetPage(this.store.photo, p));
  }
}

class ResumingSource extends FakeSource {
  readonly sent: (string | null)[] = [];
  private passes = 0;

  override photos(p: SyncPullParams): Promise<SyncPhotosResponse> {
    this.sent.push(p.cursor ?? null);
    this.passes += 1;
    const page = keysetPage(this.store.photo, { pageSize: p.pageSize });
    return Promise.resolve({ ...page, next_cursor: null, resume_cursor: `resume-${this.passes}` });
  }
}

class RecordingSource extends FakeSource {
  readonly sent: (string | null)[] = [];

  override photos(p: SyncPullParams): Promise<SyncPhotosResponse> {
    this.sent.push(p.cursor ?? null);
    return super.photos(p);
  }
}

function photos(n: number) {
  return Array.from({ length: n }, (_, i) => photoItem(`p${i + 1}`, { last_modified: 1000 + i }));
}

async function reseeds(t: TestDb): Promise<number> {
  return (await recentSyncLog(t.db, 500)).filter((l) => l.op === "reseed" && l.message === "cursor_expired").length;
}

describe("sync cursor", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 4);
  });
  afterEach(() => t.close());

  it("stores the resume cursor of the last page and starts the next pass from it", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { last_modified: 1000 })];
    const source = new ResumingSource(store);

    await pullEntity(t.db, source, "photo");
    const stored = (await getSyncState(t.db, "photo"))?.cursor_id;
    await pullEntity(t.db, source, "photo");

    expect(stored).toBe("resume-1");
    expect(source.sent).toEqual([null, "resume-1"]);
  });

  it("continues a pass on full pages and resumes the next pass from its last short page", async () => {
    const store = emptyStore();
    store.photo = photos(5);
    const source = new RecordingSource(store);

    await pullEntity(t.db, source, "photo", { pageSize: 2 });
    const stored = (await getSyncState(t.db, "photo"))?.cursor_id ?? "";
    await pullEntity(t.db, source, "photo", { pageSize: 2 });

    const kinds = source.sent.map((c) => (c ? decodeCursor(c).kind : null));
    expect(kinds.slice(0, 4)).toEqual([null, "c", "c", "r"]);
    expect(decodeCursor(stored)).toEqual({ lm: 1004, id: "p5", kind: "r" });
    expect(source.sent[3]).toBe(stored);
  });

  it("keeps the time of the last applied row when the last page of a pass is empty", async () => {
    const store = emptyStore();
    store.photo = photos(2);

    await pullEntity(t.db, new FakeSource(store), "photo", { pageSize: 2 });

    expect((await getSyncState(t.db, "photo"))?.cursor_modified).toBe(1001);
  });

  it("re-applies the rows a resumed pass serves again without duplicating them", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { last_modified: 1000 }), photoItem("p2", { last_modified: 2000 })];
    const source = new ResumingSource(store);

    await pullEntity(t.db, source, "photo");
    const again = await pullEntity(t.db, source, "photo");

    expect(again.applied).toBe(2);
    expect(await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM remote_photo`)).toEqual({ c: 2 });
  });

  it("reseeds at most once per pass when every cursor of the seed expires", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { last_modified: 1000 }), photoItem("p2", { last_modified: 2000 })];
    const source = new ItemHorizonSource(store, 5000);

    const result = await syncAll(t.db, source, { maxJobs: 40, skipIntegrity: true, pageSize: 1 });

    expect(result.jobs.stoppedReason).not.toBe("budget");
    expect(await reseeds(t)).toBe(1);
    expect(await needsInitialSeed(t.db)).toBe(true);
  });

  it("finishes the seed after the one reseed a pass allows", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { last_modified: 1000 }), photoItem("p2", { last_modified: 2000 })];
    await syncAll(t.db, new FakeSource(store), { skipIntegrity: true });
    const source = new FakeSource(store, { expireOnce: { photo: true } });

    const result = await syncAll(t.db, source, { maxJobs: 40, skipIntegrity: true });

    expect(result.jobs.stoppedReason).toBe("drained");
    expect(await reseeds(t)).toBe(1);
    expect((await getSyncState(t.db, "photo"))?.status).toBe("done");
  });
});
